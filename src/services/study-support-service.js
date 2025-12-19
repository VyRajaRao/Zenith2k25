const db = require('../database/connection');
const pdfParse = require('pdf-parse');
const fs = require('fs').promises;
const path = require('path');

/**
 * Study Support Service
 * 
 * Manages PDF syllabus parsing, mind map generation, and student progress tracking.
 * Provides comprehensive study support functionality with database persistence.
 */

class StudySupportService {
  constructor() {
    this.topicPatterns = [
      // Common syllabus patterns for topic extraction
      /^(?:unit|chapter|module|topic|section)\s*(\d+)[\s\.:]\s*(.+)$/gim,
      /^(\d+)[\s\.:]\s*(.+)$/gm,
      /^[•\-\*]\s*(.+)$/gm,
      /^([A-Z][^.!?]*[.!?])/gm
    ];
    
    this.mindMapNodeTypes = {
      ROOT: 'root',
      TOPIC: 'topic',
      SUBTOPIC: 'subtopic',
      CONCEPT: 'concept',
      RESOURCE: 'resource'
    };
  }

  /**
   * Parse PDF syllabus and extract topics
   * @param {string} pdfPath - Path to PDF file
   * @param {string} courseId - Course ID
   * @returns {Object} Parsed syllabus data or error
   */
  async parsePDFSyllabus(pdfPath, courseId) {
    try {
      // Validate course exists
      const courseResult = await db.query(
        'SELECT id, name, code FROM courses WHERE id = $1',
        [courseId]
      );

      if (courseResult.rows.length === 0) {
        return {
          success: false,
          error: 'Course not found'
        };
      }

      const course = courseResult.rows[0];

      // Read and parse PDF
      const pdfBuffer = await fs.readFile(pdfPath);
      const pdfData = await pdfParse(pdfBuffer);
      
      const extractedText = pdfData.text;
      const topics = this.extractTopicsFromText(extractedText);

      // Store syllabus in database
      const syllabusResult = await db.query(
        `INSERT INTO syllabus (course_id, title, content, pdf_path, topics)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (course_id) DO UPDATE SET
           title = EXCLUDED.title,
           content = EXCLUDED.content,
           pdf_path = EXCLUDED.pdf_path,
           topics = EXCLUDED.topics,
           updated_at = CURRENT_TIMESTAMP
         RETURNING id, course_id, title, content, pdf_path, topics, created_at, updated_at`,
        [
          courseId,
          `${course.name} Syllabus`,
          extractedText,
          pdfPath,
          JSON.stringify(topics)
        ]
      );

      const syllabus = {
        ...syllabusResult.rows[0],
        topics: JSON.parse(syllabusResult.rows[0].topics)
      };

      return {
        success: true,
        syllabus,
        extractedTopics: topics,
        textLength: extractedText.length,
        course: course
      };

    } catch (error) {
      console.error('Parse PDF syllabus error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Extract topics from syllabus text using pattern matching
   * @param {string} text - Syllabus text content
   * @returns {Array} Extracted topics
   */
  extractTopicsFromText(text) {
    const topics = [];
    const lines = text.split('\n').map(line => line.trim()).filter(line => line.length > 0);
    
    // Track processed lines to avoid duplicates
    const processedLines = new Set();
    
    for (const pattern of this.topicPatterns) {
      const matches = text.matchAll(pattern);
      
      for (const match of matches) {
        let topicText = '';
        let topicNumber = null;
        
        if (match.length === 3) {
          // Pattern with number and text (e.g., "Unit 1: Introduction")
          topicNumber = match[1];
          topicText = match[2].trim();
        } else if (match.length === 2) {
          // Pattern with just text
          topicText = match[1].trim();
        }
        
        // Clean and validate topic text
        topicText = this.cleanTopicText(topicText);
        
        if (topicText && 
            topicText.length >= 5 && 
            topicText.length <= 200 && 
            !processedLines.has(topicText.toLowerCase())) {
          
          processedLines.add(topicText.toLowerCase());
          
          topics.push({
            id: topics.length + 1,
            number: topicNumber,
            title: topicText,
            type: this.classifyTopicType(topicText),
            level: this.determineTopicLevel(topicText, topicNumber),
            keywords: this.extractKeywords(topicText)
          });
        }
      }
    }
    
    // If no topics found with patterns, try to extract from structured content
    if (topics.length === 0) {
      return this.extractTopicsFromStructuredContent(lines);
    }
    
    return topics.slice(0, 50); // Limit to 50 topics to avoid overwhelming
  }

  /**
   * Clean topic text by removing unwanted characters and formatting
   * @param {string} text - Raw topic text
   * @returns {string} Cleaned topic text
   */
  cleanTopicText(text) {
    return text
      .replace(/[^\w\s\-\(\)\,\.\:]/g, '') // Remove special characters except basic punctuation
      .replace(/\s+/g, ' ') // Normalize whitespace
      .replace(/^[\d\.\-\s]+/, '') // Remove leading numbers and punctuation
      .trim();
  }

  /**
   * Classify topic type based on content
   * @param {string} text - Topic text
   * @returns {string} Topic type
   */
  classifyTopicType(text) {
    const lowerText = text.toLowerCase();
    
    if (lowerText.includes('introduction') || lowerText.includes('overview')) {
      return 'introduction';
    } else if (lowerText.includes('conclusion') || lowerText.includes('summary')) {
      return 'conclusion';
    } else if (lowerText.includes('exercise') || lowerText.includes('problem') || lowerText.includes('assignment')) {
      return 'exercise';
    } else if (lowerText.includes('theory') || lowerText.includes('concept')) {
      return 'theory';
    } else if (lowerText.includes('practical') || lowerText.includes('application') || lowerText.includes('example')) {
      return 'practical';
    }
    
    return 'topic';
  }

  /**
   * Determine topic hierarchy level
   * @param {string} text - Topic text
   * @param {string} number - Topic number if available
   * @returns {number} Topic level (1-4)
   */
  determineTopicLevel(text, number) {
    if (number) {
      // Count dots in numbering (e.g., "1.2.3" = level 3)
      const dots = (number.match(/\./g) || []).length;
      return Math.min(dots + 1, 4);
    }
    
    // Determine level based on text characteristics
    const lowerText = text.toLowerCase();
    
    if (lowerText.includes('unit') || lowerText.includes('chapter') || lowerText.includes('module')) {
      return 1;
    } else if (lowerText.includes('section') || lowerText.includes('part')) {
      return 2;
    } else if (lowerText.includes('subsection') || lowerText.includes('topic')) {
      return 3;
    }
    
    return 2; // Default level
  }

  /**
   * Extract keywords from topic text
   * @param {string} text - Topic text
   * @returns {Array} Keywords
   */
  extractKeywords(text) {
    const stopWords = new Set([
      'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
      'from', 'up', 'about', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
      'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did'
    ]);
    
    return text
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter(word => word.length > 2 && !stopWords.has(word))
      .slice(0, 5); // Limit to 5 keywords per topic
  }

  /**
   * Extract topics from structured content when patterns fail
   * @param {Array} lines - Text lines
   * @returns {Array} Extracted topics
   */
  extractTopicsFromStructuredContent(lines) {
    const topics = [];
    
    for (let i = 0; i < lines.length && topics.length < 20; i++) {
      const line = lines[i];
      
      // Skip very short or very long lines
      if (line.length < 10 || line.length > 150) continue;
      
      // Skip lines that look like headers, footers, or page numbers
      if (/^(page|chapter|\d+)$/i.test(line.trim())) continue;
      
      // Look for lines that seem like topic headings
      if (this.looksLikeTopicHeading(line)) {
        topics.push({
          id: topics.length + 1,
          number: null,
          title: this.cleanTopicText(line),
          type: this.classifyTopicType(line),
          level: 2,
          keywords: this.extractKeywords(line)
        });
      }
    }
    
    return topics;
  }

  /**
   * Check if a line looks like a topic heading
   * @param {string} line - Text line
   * @returns {boolean} Whether line looks like a topic heading
   */
  looksLikeTopicHeading(line) {
    // Check for common topic heading patterns
    const headingPatterns = [
      /^\d+[\.\)]\s+[A-Z]/,  // "1. Topic" or "1) Topic"
      /^[A-Z][^.!?]*$/,      // All caps or title case without ending punctuation
      /^[A-Z][a-z]+(\s+[A-Z][a-z]+)*$/  // Title case
    ];
    
    return headingPatterns.some(pattern => pattern.test(line.trim()));
  }

  /**
   * Get syllabus by course ID
   * @param {string} courseId - Course ID
   * @returns {Object} Syllabus data or error
   */
  async getSyllabus(courseId) {
    try {
      const syllabusResult = await db.query(
        `SELECT s.*, c.name as course_name, c.code as course_code
         FROM syllabus s
         JOIN courses c ON s.course_id = c.id
         WHERE s.course_id = $1`,
        [courseId]
      );

      if (syllabusResult.rows.length === 0) {
        return {
          success: false,
          error: 'Syllabus not found for this course'
        };
      }

      const syllabus = {
        ...syllabusResult.rows[0],
        topics: JSON.parse(syllabusResult.rows[0].topics || '[]')
      };

      return {
        success: true,
        syllabus
      };

    } catch (error) {
      console.error('Get syllabus error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update syllabus topics
   * @param {string} syllabusId - Syllabus ID
   * @param {Array} topics - Updated topics array
   * @returns {Object} Update result
   */
  async updateSyllabusTopics(syllabusId, topics) {
    try {
      const result = await db.query(
        `UPDATE syllabus 
         SET topics = $1, updated_at = CURRENT_TIMESTAMP
         WHERE id = $2
         RETURNING id, course_id, title, topics, updated_at`,
        [JSON.stringify(topics), syllabusId]
      );

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'Syllabus not found'
        };
      }

      return {
        success: true,
        syllabus: {
          ...result.rows[0],
          topics: JSON.parse(result.rows[0].topics)
        }
      };

    } catch (error) {
      console.error('Update syllabus topics error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Generate mind map from syllabus topics
   * @param {string} courseId - Course ID
   * @param {string} userId - User ID creating the mind map
   * @returns {Object} Generated mind map or error
   */
  async generateMindMap(courseId, userId) {
    try {
      // Get syllabus and course information
      const syllabusResult = await this.getSyllabus(courseId);
      
      if (!syllabusResult.success) {
        return {
          success: false,
          error: 'Syllabus not found for this course'
        };
      }

      const syllabus = syllabusResult.syllabus;
      const topics = syllabus.topics || [];

      if (topics.length === 0) {
        return {
          success: false,
          error: 'No topics found in syllabus to generate mind map'
        };
      }

      // Generate mind map structure
      const mindMapData = this.createMindMapStructure(syllabus, topics);
      const nodes = this.generateMindMapNodes(topics, syllabus);
      const connections = this.generateMindMapConnections(nodes);

      // Store mind map in database
      const mindMapResult = await db.query(
        `INSERT INTO mind_maps (course_id, title, syllabus_id, map_data, nodes, connections, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (course_id) DO UPDATE SET
           title = EXCLUDED.title,
           syllabus_id = EXCLUDED.syllabus_id,
           map_data = EXCLUDED.map_data,
           nodes = EXCLUDED.nodes,
           connections = EXCLUDED.connections,
           created_by = EXCLUDED.created_by,
           updated_at = CURRENT_TIMESTAMP
         RETURNING id, course_id, title, syllabus_id, map_data, nodes, connections, created_by, created_at, updated_at`,
        [
          courseId,
          `${syllabus.course_name} Mind Map`,
          syllabus.id,
          JSON.stringify(mindMapData),
          JSON.stringify(nodes),
          JSON.stringify(connections),
          userId
        ]
      );

      const mindMap = {
        ...mindMapResult.rows[0],
        map_data: JSON.parse(mindMapResult.rows[0].map_data),
        nodes: JSON.parse(mindMapResult.rows[0].nodes),
        connections: JSON.parse(mindMapResult.rows[0].connections)
      };

      return {
        success: true,
        mindMap,
        topicsCount: topics.length,
        nodesCount: nodes.length,
        connectionsCount: connections.length
      };

    } catch (error) {
      console.error('Generate mind map error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Create mind map structure metadata
   * @param {Object} syllabus - Syllabus data
   * @param {Array} topics - Topics array
   * @returns {Object} Mind map structure
   */
  createMindMapStructure(syllabus, topics) {
    return {
      title: `${syllabus.course_name || 'Course'} Mind Map`,
      courseCode: syllabus.course_code,
      courseName: syllabus.course_name,
      totalTopics: topics.length,
      levels: this.analyzeLevels(topics),
      categories: this.analyzeCategories(topics),
      layout: {
        type: 'hierarchical',
        direction: 'top-down',
        spacing: {
          horizontal: 200,
          vertical: 150
        }
      },
      style: {
        theme: 'academic',
        colors: {
          root: '#2563eb',
          topic: '#3b82f6',
          subtopic: '#60a5fa',
          concept: '#93c5fd',
          resource: '#dbeafe'
        }
      },
      createdAt: new Date().toISOString()
    };
  }

  /**
   * Generate mind map nodes from topics
   * @param {Array} topics - Topics array
   * @param {Object} syllabus - Syllabus data
   * @returns {Array} Mind map nodes
   */
  generateMindMapNodes(topics, syllabus) {
    const nodes = [];

    // Create root node
    const rootNode = {
      id: 'root',
      type: this.mindMapNodeTypes.ROOT,
      title: syllabus.course_name,
      subtitle: syllabus.course_code,
      level: 0,
      position: { x: 0, y: 0 },
      style: {
        color: '#2563eb',
        size: 'large',
        shape: 'circle'
      },
      data: {
        courseId: syllabus.course_id,
        syllabusId: syllabus.id
      }
    };
    nodes.push(rootNode);

    // Group topics by level
    const topicsByLevel = this.groupTopicsByLevel(topics);

    // Generate nodes for each level
    Object.keys(topicsByLevel).forEach(level => {
      const levelTopics = topicsByLevel[level];
      const levelNum = parseInt(level);

      levelTopics.forEach((topic, index) => {
        // Use a unique ID based on level and index to avoid duplicates
        const uniqueId = `topic_${levelNum}_${index}`;
        const node = {
          id: uniqueId,
          type: this.getNodeTypeForTopic(topic, levelNum),
          title: topic.title,
          subtitle: topic.number ? `Topic ${topic.number}` : null,
          level: levelNum,
          position: this.calculateNodePosition(levelNum, index, levelTopics.length),
          style: this.getNodeStyle(topic, levelNum),
          data: {
            topicId: topic.id,
            keywords: topic.keywords || [],
            type: topic.type,
            originalText: topic.title
          },
          resources: []
        };

        nodes.push(node);
      });
    });

    return nodes;
  }

  /**
   * Group topics by their hierarchy level
   * @param {Array} topics - Topics array
   * @returns {Object} Topics grouped by level
   */
  groupTopicsByLevel(topics) {
    const grouped = {};
    
    topics.forEach(topic => {
      const level = topic.level || 1;
      if (!grouped[level]) {
        grouped[level] = [];
      }
      grouped[level].push(topic);
    });

    return grouped;
  }

  /**
   * Get appropriate node type for topic based on level
   * @param {Object} topic - Topic data
   * @param {number} level - Topic level
   * @returns {string} Node type
   */
  getNodeTypeForTopic(topic, level) {
    if (level === 1) return this.mindMapNodeTypes.TOPIC;
    if (level === 2) return this.mindMapNodeTypes.SUBTOPIC;
    return this.mindMapNodeTypes.CONCEPT;
  }

  /**
   * Calculate node position in mind map
   * @param {number} level - Node level
   * @param {number} index - Node index in level
   * @param {number} totalInLevel - Total nodes in level
   * @returns {Object} Position coordinates
   */
  calculateNodePosition(level, index, totalInLevel) {
    const baseY = level * 150; // Vertical spacing between levels
    const totalWidth = Math.max(totalInLevel * 200, 800); // Minimum width
    const startX = -(totalWidth / 2);
    const spacing = totalWidth / (totalInLevel + 1);
    
    return {
      x: startX + (spacing * (index + 1)),
      y: baseY
    };
  }

  /**
   * Get node styling based on topic and level
   * @param {Object} topic - Topic data
   * @param {number} level - Topic level
   * @returns {Object} Node style
   */
  getNodeStyle(topic, level) {
    const colors = {
      1: '#3b82f6',
      2: '#60a5fa',
      3: '#93c5fd',
      4: '#dbeafe'
    };

    const sizes = {
      1: 'large',
      2: 'medium',
      3: 'small',
      4: 'small'
    };

    return {
      color: colors[level] || colors[4],
      size: sizes[level] || sizes[4],
      shape: level === 1 ? 'rectangle' : 'ellipse',
      borderWidth: level === 1 ? 3 : 2,
      fontSize: Math.max(14 - level, 10)
    };
  }

  /**
   * Generate connections between mind map nodes
   * @param {Array} nodes - Mind map nodes
   * @returns {Array} Node connections
   */
  generateMindMapConnections(nodes) {
    const connections = [];
    const rootNode = nodes.find(node => node.type === this.mindMapNodeTypes.ROOT);
    
    if (!rootNode) return connections;

    // Group nodes by level
    const nodesByLevel = {};
    nodes.forEach(node => {
      if (node.level > 0) {
        if (!nodesByLevel[node.level]) {
          nodesByLevel[node.level] = [];
        }
        nodesByLevel[node.level].push(node);
      }
    });

    // Connect root to the lowest available level (not necessarily level 1)
    const levels = Object.keys(nodesByLevel).map(l => parseInt(l)).sort((a, b) => a - b);
    const firstLevel = levels[0];
    
    if (firstLevel && nodesByLevel[firstLevel]) {
      nodesByLevel[firstLevel].forEach(node => {
        connections.push({
          id: `conn_root_${node.id}`,
          source: rootNode.id,
          target: node.id,
          type: 'hierarchical',
          style: {
            strokeWidth: 3,
            stroke: '#374151',
            animated: false
          }
        });
      });
    }

    // Connect nodes between consecutive levels
    for (let i = 0; i < levels.length - 1; i++) {
      const currentLevel = levels[i];
      const nextLevel = levels[i + 1];
      
      const currentLevelNodes = nodesByLevel[currentLevel];
      const nextLevelNodes = nodesByLevel[nextLevel];

      if (nextLevelNodes && currentLevelNodes && nextLevel === currentLevel + 1) {
        // Only connect to immediately next level (no level gaps)
        currentLevelNodes.forEach((parentNode, parentIndex) => {
          const childrenPerParent = Math.ceil(nextLevelNodes.length / currentLevelNodes.length);
          const startIndex = parentIndex * childrenPerParent;
          const endIndex = Math.min(startIndex + childrenPerParent, nextLevelNodes.length);

          for (let i = startIndex; i < endIndex; i++) {
            const childNode = nextLevelNodes[i];
            connections.push({
              id: `conn_${parentNode.id}_${childNode.id}`,
              source: parentNode.id,
              target: childNode.id,
              type: 'hierarchical',
              style: {
                strokeWidth: 2,
                stroke: '#6b7280',
                animated: false
              }
            });
          }
        });
      } else if (nextLevelNodes && currentLevelNodes && nextLevel > currentLevel + 1) {
        // Handle level gaps - connect to the next available level
        currentLevelNodes.forEach((parentNode, parentIndex) => {
          const childrenPerParent = Math.ceil(nextLevelNodes.length / currentLevelNodes.length);
          const startIndex = parentIndex * childrenPerParent;
          const endIndex = Math.min(startIndex + childrenPerParent, nextLevelNodes.length);

          for (let i = startIndex; i < endIndex; i++) {
            const childNode = nextLevelNodes[i];
            connections.push({
              id: `conn_${parentNode.id}_${childNode.id}`,
              source: parentNode.id,
              target: childNode.id,
              type: 'hierarchical',
              style: {
                strokeWidth: 2,
                stroke: '#6b7280',
                animated: false
              }
            });
          }
        });
      }
    }

    return connections;
  }

  /**
   * Link resources to mind map nodes
   * @param {string} mindMapId - Mind map ID
   * @param {Array} resources - Resources to link
   * @returns {Object} Linking result
   */
  async linkResourcesToMindMap(mindMapId, resources) {
    try {
      // Get mind map
      const mindMapResult = await db.query(
        'SELECT id, nodes, course_id FROM mind_maps WHERE id = $1',
        [mindMapId]
      );

      if (mindMapResult.rows.length === 0) {
        return {
          success: false,
          error: 'Mind map not found'
        };
      }

      const mindMap = mindMapResult.rows[0];
      const nodes = JSON.parse(mindMap.nodes || '[]');
      const courseId = mindMap.course_id;

      // Store resources in database
      const linkedResources = [];
      
      for (const resource of resources) {
        const resourceResult = await db.query(
          `INSERT INTO study_resources (course_id, title, description, resource_type, resource_url, file_path, tags)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, title, description, resource_type, resource_url, file_path, tags`,
          [
            courseId,
            resource.title,
            resource.description || '',
            resource.type || 'link',
            resource.url || null,
            resource.filePath || null,
            JSON.stringify(resource.tags || [])
          ]
        );

        linkedResources.push({
          ...resourceResult.rows[0],
          tags: JSON.parse(resourceResult.rows[0].tags || '[]')
        });
      }

      // Link resources to appropriate nodes based on keywords
      const updatedNodes = this.linkResourcesToNodes(nodes, linkedResources);

      // Update mind map with linked resources
      await db.query(
        'UPDATE mind_maps SET nodes = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [JSON.stringify(updatedNodes), mindMapId]
      );

      return {
        success: true,
        linkedResources: linkedResources.length,
        updatedNodes: updatedNodes.length
      };

    } catch (error) {
      console.error('Link resources to mind map error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Link resources to nodes based on keyword matching
   * @param {Array} nodes - Mind map nodes
   * @param {Array} resources - Available resources
   * @returns {Array} Updated nodes with linked resources
   */
  linkResourcesToNodes(nodes, resources) {
    return nodes.map(node => {
      if (node.type === this.mindMapNodeTypes.ROOT) {
        return node;
      }

      const nodeKeywords = (node.data && node.data.keywords) || [];
      const nodeTitle = (node.title || '').toLowerCase();
      
      const relevantResources = resources.filter(resource => {
        const resourceTitle = resource.title.toLowerCase();
        const resourceTags = resource.tags || [];
        
        // Check for keyword matches
        const keywordMatch = nodeKeywords.some(keyword => 
          resourceTitle.includes(keyword.toLowerCase()) ||
          resourceTags.some(tag => tag.toLowerCase().includes(keyword.toLowerCase()))
        );
        
        // Check for title similarity
        const titleMatch = nodeTitle.includes(resourceTitle) || resourceTitle.includes(nodeTitle);
        
        return keywordMatch || titleMatch;
      });

      return {
        ...node,
        resources: relevantResources.map(resource => ({
          id: resource.id,
          title: resource.title,
          type: resource.resource_type,
          url: resource.resource_url,
          filePath: resource.file_path
        }))
      };
    });
  }

  /**
   * Get mind map by course ID
   * @param {string} courseId - Course ID
   * @returns {Object} Mind map data or error
   */
  async getMindMap(courseId) {
    try {
      const mindMapResult = await db.query(
        `SELECT mm.*, c.name as course_name, c.code as course_code
         FROM mind_maps mm
         JOIN courses c ON mm.course_id = c.id
         WHERE mm.course_id = $1`,
        [courseId]
      );

      if (mindMapResult.rows.length === 0) {
        return {
          success: false,
          error: 'Mind map not found for this course'
        };
      }

      const mindMap = {
        ...mindMapResult.rows[0],
        map_data: JSON.parse(mindMapResult.rows[0].map_data),
        nodes: JSON.parse(mindMapResult.rows[0].nodes),
        connections: JSON.parse(mindMapResult.rows[0].connections)
      };

      return {
        success: true,
        mindMap
      };

    } catch (error) {
      console.error('Get mind map error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Analyze topic levels for mind map structure
   * @param {Array} topics - Topics array
   * @returns {Object} Level analysis
   */
  analyzeLevels(topics) {
    const levels = {};
    topics.forEach(topic => {
      const level = topic.level || 1;
      levels[level] = (levels[level] || 0) + 1;
    });
    return levels;
  }

  /**
   * Analyze topic categories for mind map structure
   * @param {Array} topics - Topics array
   * @returns {Object} Category analysis
   */
  analyzeCategories(topics) {
    const categories = {};
    topics.forEach(topic => {
      const type = topic.type || 'general';
      categories[type] = (categories[type] || 0) + 1;
    });
    return categories;
  }

  /**
   * Track student interaction with study materials
   * @param {string} studentId - Student ID
   * @param {Object} interactionData - Interaction details
   * @returns {Object} Tracking result
   */
  async trackStudentProgress(studentId, interactionData) {
    try {
      const {
        mindMapId,
        resourceId,
        progressType,
        progressData = {},
        progressPercentage = 0
      } = interactionData;

      // Validate required fields
      if (!studentId || !progressType) {
        return {
          success: false,
          error: 'Missing required fields: studentId, progressType'
        };
      }

      // Validate progress type
      const validProgressTypes = ['viewed', 'completed', 'bookmarked', 'noted'];
      if (!validProgressTypes.includes(progressType)) {
        return {
          success: false,
          error: `Invalid progress type. Valid types: ${validProgressTypes.join(', ')}`
        };
      }

      // Validate student exists
      const studentResult = await db.query(
        'SELECT id FROM students WHERE id = $1',
        [studentId]
      );

      if (studentResult.rows.length === 0) {
        return {
          success: false,
          error: 'Student not found'
        };
      }

      // Check if progress record already exists
      let whereClause = 'student_id = $1 AND progress_type = $2';
      let params = [studentId, progressType];
      let paramCount = 2;

      if (mindMapId) {
        paramCount++;
        whereClause += ` AND mind_map_id = $${paramCount}`;
        params.push(mindMapId);
      }

      if (resourceId) {
        paramCount++;
        whereClause += ` AND resource_id = $${paramCount}`;
        params.push(resourceId);
      }

      const existingProgress = await db.query(
        `SELECT id FROM student_progress WHERE ${whereClause}`,
        params
      );

      let progressResult;

      if (existingProgress.rows.length > 0) {
        // Update existing progress
        const progressId = existingProgress.rows[0].id;
        progressResult = await db.query(
          `UPDATE student_progress 
           SET progress_data = $1, 
               progress_percentage = $2, 
               last_accessed = CURRENT_TIMESTAMP,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3
           RETURNING id, student_id, mind_map_id, resource_id, progress_type, 
                     progress_data, progress_percentage, last_accessed, created_at, updated_at`,
          [JSON.stringify(progressData), progressPercentage, progressId]
        );
      } else {
        // Create new progress record
        progressResult = await db.query(
          `INSERT INTO student_progress (student_id, mind_map_id, resource_id, progress_type, 
                                        progress_data, progress_percentage, last_accessed)
           VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
           RETURNING id, student_id, mind_map_id, resource_id, progress_type, 
                     progress_data, progress_percentage, last_accessed, created_at, updated_at`,
          [studentId, mindMapId, resourceId, progressType, JSON.stringify(progressData), progressPercentage]
        );
      }

      const progress = {
        ...progressResult.rows[0],
        progress_data: JSON.parse(progressResult.rows[0].progress_data)
      };

      return {
        success: true,
        progress,
        isUpdate: existingProgress.rows.length > 0
      };

    } catch (error) {
      console.error('Track student progress error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get student progress for a course
   * @param {string} studentId - Student ID
   * @param {string} courseId - Course ID (optional)
   * @returns {Object} Student progress data
   */
  async getStudentProgress(studentId, courseId = null) {
    try {
      let query = `
        SELECT sp.*, 
               mm.title as mind_map_title, mm.course_id,
               sr.title as resource_title, sr.resource_type,
               c.name as course_name, c.code as course_code
        FROM student_progress sp
        LEFT JOIN mind_maps mm ON sp.mind_map_id = mm.id
        LEFT JOIN study_resources sr ON sp.resource_id = sr.id
        LEFT JOIN courses c ON (mm.course_id = c.id OR sr.course_id = c.id)
        WHERE sp.student_id = $1
      `;

      const params = [studentId];

      if (courseId) {
        query += ' AND (mm.course_id = $2 OR sr.course_id = $2)';
        params.push(courseId);
      }

      query += ' ORDER BY sp.last_accessed DESC';

      const progressResult = await db.query(query, params);

      const progressRecords = progressResult.rows.map(record => ({
        ...record,
        progress_data: JSON.parse(record.progress_data || '{}')
      }));

      // Calculate overall progress statistics
      const stats = this.calculateProgressStatistics(progressRecords);

      return {
        success: true,
        progress: progressRecords,
        statistics: stats
      };

    } catch (error) {
      console.error('Get student progress error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Calculate progress statistics
   * @param {Array} progressRecords - Progress records
   * @returns {Object} Progress statistics
   */
  calculateProgressStatistics(progressRecords) {
    const stats = {
      totalInteractions: progressRecords.length,
      byType: {},
      byCourse: {},
      averageProgress: 0,
      lastActivity: null,
      streakDays: 0
    };

    if (progressRecords.length === 0) {
      return stats;
    }

    // Group by progress type
    progressRecords.forEach(record => {
      const type = record.progress_type;
      stats.byType[type] = (stats.byType[type] || 0) + 1;

      // Group by course
      if (record.course_name) {
        const courseName = record.course_name;
        if (!stats.byCourse[courseName]) {
          stats.byCourse[courseName] = {
            interactions: 0,
            averageProgress: 0,
            lastActivity: null
          };
        }
        stats.byCourse[courseName].interactions++;
        stats.byCourse[courseName].averageProgress += record.progress_percentage;
        
        if (!stats.byCourse[courseName].lastActivity || 
            new Date(record.last_accessed) > new Date(stats.byCourse[courseName].lastActivity)) {
          stats.byCourse[courseName].lastActivity = record.last_accessed;
        }
      }
    });

    // Calculate average progress
    const totalProgress = progressRecords.reduce((sum, record) => sum + record.progress_percentage, 0);
    stats.averageProgress = Math.round(totalProgress / progressRecords.length);

    // Calculate course averages
    Object.keys(stats.byCourse).forEach(courseName => {
      const courseStats = stats.byCourse[courseName];
      courseStats.averageProgress = Math.round(courseStats.averageProgress / courseStats.interactions);
    });

    // Find last activity - get the most recent date
    stats.lastActivity = progressRecords.reduce((latest, record) => {
      const recordDate = new Date(record.last_accessed);
      const latestDate = new Date(latest);
      return recordDate > latestDate ? record.last_accessed : latest;
    }, progressRecords[0].last_accessed);

    // Calculate streak (simplified - consecutive days with activity)
    stats.streakDays = this.calculateActivityStreak(progressRecords);

    return stats;
  }

  /**
   * Calculate activity streak in days
   * @param {Array} progressRecords - Progress records ordered by date
   * @returns {number} Streak days
   */
  calculateActivityStreak(progressRecords) {
    if (progressRecords.length === 0) return 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const activityDates = new Set();
    progressRecords.forEach(record => {
      const date = new Date(record.last_accessed);
      date.setHours(0, 0, 0, 0);
      activityDates.add(date.getTime());
    });

    const sortedDates = Array.from(activityDates).sort((a, b) => b - a);
    
    let streak = 0;
    let currentDate = today.getTime();

    for (const activityDate of sortedDates) {
      if (activityDate === currentDate) {
        streak++;
        currentDate -= 24 * 60 * 60 * 1000; // Go back one day
      } else if (activityDate === currentDate + 24 * 60 * 60 * 1000) {
        // Allow for yesterday if today has no activity
        streak++;
        currentDate = activityDate - 24 * 60 * 60 * 1000;
      } else {
        break;
      }
    }

    return streak;
  }

  /**
   * Get mind map with student progress
   * @param {string} courseId - Course ID
   * @param {string} studentId - Student ID
   * @returns {Object} Mind map with progress data
   */
  async getMindMapWithProgress(courseId, studentId) {
    try {
      // Get mind map
      const mindMapResult = await this.getMindMap(courseId);
      
      if (!mindMapResult.success) {
        return mindMapResult;
      }

      const mindMap = mindMapResult.mindMap;

      // Get student progress for this mind map
      const progressResult = await db.query(
        `SELECT progress_type, progress_data, progress_percentage, last_accessed
         FROM student_progress 
         WHERE student_id = $1 AND mind_map_id = $2`,
        [studentId, mindMap.id]
      );

      const progressRecords = progressResult.rows.map(record => ({
        ...record,
        progress_data: JSON.parse(record.progress_data || '{}')
      }));

      // Add progress data to mind map nodes
      const nodesWithProgress = mindMap.nodes.map(node => {
        const nodeProgress = progressRecords.filter(progress => 
          progress.progress_data.nodeId === node.id
        );

        return {
          ...node,
          progress: {
            viewed: nodeProgress.some(p => p.progress_type === 'viewed'),
            completed: nodeProgress.some(p => p.progress_type === 'completed'),
            bookmarked: nodeProgress.some(p => p.progress_type === 'bookmarked'),
            noted: nodeProgress.some(p => p.progress_type === 'noted'),
            percentage: nodeProgress.reduce((max, p) => Math.max(max, p.progress_percentage), 0),
            lastAccessed: nodeProgress.reduce((latest, p) => 
              !latest || new Date(p.last_accessed) > new Date(latest) ? p.last_accessed : latest, null
            )
          }
        };
      });

      return {
        success: true,
        mindMap: {
          ...mindMap,
          nodes: nodesWithProgress
        },
        progressSummary: {
          totalNodes: mindMap.nodes.length,
          viewedNodes: nodesWithProgress.filter(n => n.progress.viewed).length,
          completedNodes: nodesWithProgress.filter(n => n.progress.completed).length,
          bookmarkedNodes: nodesWithProgress.filter(n => n.progress.bookmarked).length,
          overallProgress: Math.round(
            nodesWithProgress.reduce((sum, n) => sum + n.progress.percentage, 0) / mindMap.nodes.length
          )
        }
      };

    } catch (error) {
      console.error('Get mind map with progress error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Update mind map node progress
   * @param {string} studentId - Student ID
   * @param {string} mindMapId - Mind map ID
   * @param {string} nodeId - Node ID
   * @param {Object} progressUpdate - Progress update data
   * @returns {Object} Update result
   */
  async updateNodeProgress(studentId, mindMapId, nodeId, progressUpdate) {
    try {
      const { progressType, progressPercentage = 0, notes = '' } = progressUpdate;

      const progressData = {
        nodeId,
        notes,
        timestamp: new Date().toISOString()
      };

      const result = await this.trackStudentProgress(studentId, {
        mindMapId,
        progressType,
        progressData,
        progressPercentage
      });

      return result;

    } catch (error) {
      console.error('Update node progress error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Get all study resources for a course
   * @param {string} courseId - Course ID
   * @returns {Object} Study resources
   */
  async getStudyResources(courseId) {
    try {
      const resourcesResult = await db.query(
        `SELECT sr.*, c.name as course_name, c.code as course_code
         FROM study_resources sr
         JOIN courses c ON sr.course_id = c.id
         WHERE sr.course_id = $1
         ORDER BY sr.created_at DESC`,
        [courseId]
      );

      const resources = resourcesResult.rows.map(resource => ({
        ...resource,
        tags: JSON.parse(resource.tags || '[]')
      }));

      return {
        success: true,
        resources
      };

    } catch (error) {
      console.error('Get study resources error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = StudySupportService;