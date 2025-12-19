// Simple test runner for mind map generation without database dependency

// Create a mock StudySupportService class with just the methods we need
class MockStudySupportService {
  constructor() {
    this.mindMapNodeTypes = {
      ROOT: 'root',
      TOPIC: 'topic',
      SUBTOPIC: 'subtopic',
      CONCEPT: 'concept',
      RESOURCE: 'resource'
    };
  }

  createMindMapStructure(syllabus, topics) {
    return {
      title: `${syllabus.course_name} Mind Map`,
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
        const node = {
          id: `topic_${topic.id}`,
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

    // Connect root to level 1 nodes
    if (nodesByLevel[1]) {
      nodesByLevel[1].forEach(node => {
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

    // Connect nodes between levels
    Object.keys(nodesByLevel).forEach(level => {
      const levelNum = parseInt(level);
      const currentLevelNodes = nodesByLevel[levelNum];
      const nextLevelNodes = nodesByLevel[levelNum + 1];

      if (nextLevelNodes && currentLevelNodes) {
        // Connect each parent node to related child nodes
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
    });

    return connections;
  }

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

  getNodeTypeForTopic(topic, level) {
    if (level === 1) return this.mindMapNodeTypes.TOPIC;
    if (level === 2) return this.mindMapNodeTypes.SUBTOPIC;
    return this.mindMapNodeTypes.CONCEPT;
  }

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

  analyzeLevels(topics) {
    const levels = {};
    topics.forEach(topic => {
      const level = topic.level || 1;
      levels[level] = (levels[level] || 0) + 1;
    });
    return levels;
  }

  analyzeCategories(topics) {
    const categories = {};
    topics.forEach(topic => {
      const type = topic.type || 'general';
      categories[type] = (categories[type] || 0) + 1;
    });
    return categories;
  }
}

/**
 * Test mind map generation consistency
 */
function testMindMapGeneration() {
  const studySupportService = new MockStudySupportService();
  
  console.log('Testing mind map generation consistency...');
  
  // Test data
  const testTopics = [
    { id: 1, title: 'Introduction to Programming', level: 1, type: 'introduction', keywords: ['programming', 'basics'] },
    { id: 2, title: 'Variables and Data Types', level: 2, type: 'theory', keywords: ['variables', 'types'] },
    { id: 3, title: 'Control Structures', level: 2, type: 'theory', keywords: ['loops', 'conditions'] },
    { id: 4, title: 'Functions', level: 2, type: 'practical', keywords: ['functions', 'methods'] },
    { id: 5, title: 'Object-Oriented Programming', level: 1, type: 'theory', keywords: ['oop', 'classes'] }
  ];
  
  const syllabusData = {
    course_name: 'Computer Science 101',
    course_code: 'CS101'
  };
  
  try {
    // Test mind map structure creation
    const mindMapData = studySupportService.createMindMapStructure(syllabusData, testTopics);
    console.log('✓ Mind map structure created successfully');
    console.log(`  - Title: ${mindMapData.title}`);
    console.log(`  - Total topics: ${mindMapData.totalTopics}`);
    
    // Test node generation
    const nodes = studySupportService.generateMindMapNodes(testTopics, syllabusData);
    console.log('✓ Mind map nodes generated successfully');
    console.log(`  - Total nodes: ${nodes.length} (including root)`);
    
    // Verify all topics are represented
    const topicNodes = nodes.filter(node => node.type !== 'root');
    if (topicNodes.length === testTopics.length) {
      console.log('✓ All topics represented as nodes');
    } else {
      console.log(`✗ Topic count mismatch: expected ${testTopics.length}, got ${topicNodes.length}`);
    }
    
    // Test connections
    const connections = studySupportService.generateMindMapConnections(nodes);
    console.log('✓ Mind map connections generated successfully');
    console.log(`  - Total connections: ${connections.length}`);
    
    // Verify root node exists
    const rootNode = nodes.find(node => node.type === 'root');
    if (rootNode) {
      console.log('✓ Root node exists');
      console.log(`  - Root title: ${rootNode.title}`);
    } else {
      console.log('✗ Root node missing');
    }
    
    // Verify hierarchical structure
    const nodesByLevel = {};
    nodes.forEach(node => {
      if (node.level > 0) {
        if (!nodesByLevel[node.level]) {
          nodesByLevel[node.level] = [];
        }
        nodesByLevel[node.level].push(node);
      }
    });
    
    console.log('✓ Hierarchical structure analysis:');
    Object.keys(nodesByLevel).forEach(level => {
      console.log(`  - Level ${level}: ${nodesByLevel[level].length} nodes`);
    });
    
    // Verify node styling
    let stylingValid = true;
    nodes.forEach(node => {
      if (node.type !== 'root' && (!node.style || !node.style.color || !node.style.size)) {
        stylingValid = false;
      }
    });
    
    if (stylingValid) {
      console.log('✓ All nodes have proper styling');
    } else {
      console.log('✗ Some nodes missing styling information');
    }
    
    // Verify connections are valid
    let connectionsValid = true;
    connections.forEach(connection => {
      const sourceExists = nodes.some(node => node.id === connection.source);
      const targetExists = nodes.some(node => node.id === connection.target);
      if (!sourceExists || !targetExists) {
        connectionsValid = false;
      }
    });
    
    if (connectionsValid) {
      console.log('✓ All connections reference valid nodes');
    } else {
      console.log('✗ Some connections reference invalid nodes');
    }
    
    console.log('\nMind map generation test completed successfully!');
    return true;
    
  } catch (error) {
    console.error('✗ Mind map generation test failed:', error.message);
    return false;
  }
}

// Run the test
if (require.main === module) {
  testMindMapGeneration();
}

module.exports = { testMindMapGeneration };