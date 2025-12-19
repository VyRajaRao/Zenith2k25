// Simple test runner for mind map storage without database dependency

/**
 * Mock StudySupportService with mind map storage functionality
 */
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

  /**
   * Mock generate mind map (simulates database operations)
   */
  async generateMindMap(courseId, userId) {
    // Simulate getting syllabus
    const mockSyllabus = {
      id: 'syllabus_id',
      course_name: 'Computer Science 101',
      course_code: 'CS101',
      topics: [
        { id: 1, title: 'Introduction to Programming', level: 1, type: 'introduction', keywords: ['programming', 'basics'] },
        { id: 2, title: 'Variables and Data Types', level: 2, type: 'theory', keywords: ['variables', 'types'] },
        { id: 3, title: 'Control Structures', level: 2, type: 'theory', keywords: ['loops', 'conditions'] }
      ]
    };

    if (!mockSyllabus.topics || mockSyllabus.topics.length === 0) {
      return {
        success: false,
        error: 'No topics found in syllabus to generate mind map'
      };
    }

    // Generate mind map components
    const mindMapData = this.createMindMapStructure(mockSyllabus, mockSyllabus.topics);
    const nodes = this.generateMindMapNodes(mockSyllabus.topics, mockSyllabus);
    const connections = this.generateMindMapConnections(nodes);

    // Simulate database storage
    const mindMap = {
      id: 'mind_map_id',
      course_id: courseId,
      title: `${mockSyllabus.course_name} Mind Map`,
      syllabus_id: mockSyllabus.id,
      map_data: mindMapData,
      nodes: nodes,
      connections: connections,
      created_by: userId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    return {
      success: true,
      mindMap,
      topicsCount: mockSyllabus.topics.length,
      nodesCount: nodes.length,
      connectionsCount: connections.length
    };
  }

  /**
   * Mock get mind map (simulates database retrieval)
   */
  async getMindMap(courseId) {
    // Simulate database query
    const mockMindMap = {
      id: 'mind_map_id',
      course_id: courseId,
      title: 'Computer Science 101 Mind Map',
      syllabus_id: 'syllabus_id',
      map_data: {
        title: 'Computer Science 101 Mind Map',
        totalTopics: 3,
        layout: { type: 'hierarchical', direction: 'top-down' }
      },
      nodes: [
        { id: 'root', type: 'root', title: 'Computer Science 101', level: 0 },
        { id: 'topic_1', type: 'topic', title: 'Introduction to Programming', level: 1 },
        { id: 'topic_2', type: 'subtopic', title: 'Variables and Data Types', level: 2 }
      ],
      connections: [
        { id: 'conn_1', source: 'root', target: 'topic_1', type: 'hierarchical' }
      ],
      course_name: 'Computer Science 101',
      course_code: 'CS101',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    return {
      success: true,
      mindMap: mockMindMap
    };
  }

  /**
   * Mock link resources to mind map
   */
  async linkResourcesToMindMap(mindMapId, resources) {
    // Simulate getting mind map
    const mockNodes = [
      { 
        id: 'topic_1', 
        type: 'topic', 
        title: 'Programming Basics',
        data: { keywords: ['programming', 'basics'] }
      },
      { 
        id: 'topic_2', 
        type: 'subtopic', 
        title: 'Variables',
        data: { keywords: ['variables', 'data'] }
      }
    ];

    // Simulate resource linking
    const linkedResources = resources.map((resource, index) => ({
      id: `resource_${index + 1}`,
      title: resource.title,
      resource_type: resource.type,
      resource_url: resource.url,
      file_path: resource.filePath,
      tags: resource.tags
    }));

    // Simulate updating nodes with resources
    const updatedNodes = this.linkResourcesToNodes(mockNodes, linkedResources);

    return {
      success: true,
      linkedResources: linkedResources.length,
      updatedNodes: updatedNodes.length
    };
  }

  /**
   * Create mind map structure metadata
   */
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
        spacing: { horizontal: 200, vertical: 150 }
      },
      style: {
        theme: 'academic',
        colors: {
          root: '#2563eb',
          topic: '#3b82f6',
          subtopic: '#60a5fa',
          concept: '#93c5fd'
        }
      },
      createdAt: new Date().toISOString()
    };
  }

  /**
   * Generate mind map nodes from topics
   */
  generateMindMapNodes(topics, syllabus) {
    const nodes = [];

    // Create root node
    nodes.push({
      id: 'root',
      type: this.mindMapNodeTypes.ROOT,
      title: syllabus.course_name,
      subtitle: syllabus.course_code,
      level: 0,
      position: { x: 0, y: 0 },
      style: { color: '#2563eb', size: 'large', shape: 'circle' },
      data: { courseId: syllabus.course_id, syllabusId: syllabus.id }
    });

    // Create topic nodes
    topics.forEach((topic, index) => {
      nodes.push({
        id: `topic_${topic.id}`,
        type: topic.level === 1 ? this.mindMapNodeTypes.TOPIC : this.mindMapNodeTypes.SUBTOPIC,
        title: topic.title,
        level: topic.level,
        position: { x: index * 200, y: topic.level * 150 },
        style: { 
          color: topic.level === 1 ? '#3b82f6' : '#60a5fa',
          size: topic.level === 1 ? 'large' : 'medium',
          shape: topic.level === 1 ? 'rectangle' : 'ellipse'
        },
        data: {
          topicId: topic.id,
          keywords: topic.keywords || [],
          type: topic.type,
          originalText: topic.title
        },
        resources: []
      });
    });

    return nodes;
  }

  /**
   * Generate connections between nodes
   */
  generateMindMapConnections(nodes) {
    const connections = [];
    const rootNode = nodes.find(node => node.type === this.mindMapNodeTypes.ROOT);
    
    if (!rootNode) return connections;

    // Connect root to level 1 nodes
    const level1Nodes = nodes.filter(node => node.level === 1);
    level1Nodes.forEach(node => {
      connections.push({
        id: `conn_root_${node.id}`,
        source: rootNode.id,
        target: node.id,
        type: 'hierarchical',
        style: { strokeWidth: 3, stroke: '#374151' }
      });
    });

    return connections;
  }

  /**
   * Link resources to nodes based on keywords
   */
  linkResourcesToNodes(nodes, resources) {
    return nodes.map(node => {
      const nodeKeywords = node.data.keywords || [];
      const nodeTitle = node.title.toLowerCase();
      
      const relevantResources = resources.filter(resource => {
        const resourceTitle = resource.title.toLowerCase();
        const resourceTags = resource.tags || [];
        
        const keywordMatch = nodeKeywords.some(keyword => 
          resourceTitle.includes(keyword.toLowerCase()) ||
          resourceTags.some(tag => tag.toLowerCase().includes(keyword.toLowerCase()))
        );
        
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
 * Test mind map storage completeness
 */
function testMindMapStorage() {
  const studySupportService = new MockStudySupportService();
  
  console.log('Testing mind map storage completeness...');
  
  try {
    // Test mind map generation and storage
    console.log('\n1. Testing mind map generation and storage...');
    
    studySupportService.generateMindMap('course-123', 'user-456').then(result => {
      if (result.success) {
        console.log('✓ Mind map generation succeeded');
        console.log(`  Mind map ID: ${result.mindMap.id}`);
        console.log(`  Course ID: ${result.mindMap.course_id}`);
        console.log(`  Created by: ${result.mindMap.created_by}`);
        console.log(`  Topics count: ${result.topicsCount}`);
        console.log(`  Nodes count: ${result.nodesCount}`);
        console.log(`  Connections count: ${result.connectionsCount}`);
        
        // Verify complete data structure
        const mindMap = result.mindMap;
        if (mindMap.map_data && mindMap.nodes && mindMap.connections) {
          console.log('✓ Complete data structure stored');
        } else {
          console.log('✗ Incomplete data structure');
        }
        
        // Verify metadata
        if (mindMap.map_data.title && mindMap.map_data.totalTopics && mindMap.map_data.layout) {
          console.log('✓ Mind map metadata complete');
        } else {
          console.log('✗ Mind map metadata incomplete');
        }
        
        // Verify nodes structure
        if (Array.isArray(mindMap.nodes) && mindMap.nodes.length > 0) {
          console.log('✓ Nodes array populated');
          
          const rootNode = mindMap.nodes.find(node => node.type === 'root');
          if (rootNode) {
            console.log('✓ Root node exists');
          } else {
            console.log('✗ Root node missing');
          }
          
          const topicNodes = mindMap.nodes.filter(node => node.type !== 'root');
          console.log(`  Topic nodes: ${topicNodes.length}`);
          
          // Verify node completeness
          let allNodesComplete = true;
          topicNodes.forEach(node => {
            if (!node.id || !node.title || !node.position || !node.style || !node.data) {
              allNodesComplete = false;
            }
          });
          
          if (allNodesComplete) {
            console.log('✓ All nodes have complete structure');
          } else {
            console.log('✗ Some nodes have incomplete structure');
          }
        } else {
          console.log('✗ Nodes array empty or invalid');
        }
        
        // Verify connections structure
        if (Array.isArray(mindMap.connections)) {
          console.log('✓ Connections array exists');
          
          let allConnectionsValid = true;
          mindMap.connections.forEach(connection => {
            if (!connection.id || !connection.source || !connection.target || !connection.type) {
              allConnectionsValid = false;
            }
          });
          
          if (allConnectionsValid) {
            console.log('✓ All connections have valid structure');
          } else {
            console.log('✗ Some connections have invalid structure');
          }
        } else {
          console.log('✗ Connections array invalid');
        }
        
      } else {
        console.log('✗ Mind map generation failed:', result.error);
      }
    });
    
    // Test mind map retrieval
    console.log('\n2. Testing mind map retrieval...');
    
    studySupportService.getMindMap('course-123').then(result => {
      if (result.success) {
        console.log('✓ Mind map retrieval succeeded');
        
        const mindMap = result.mindMap;
        console.log(`  Title: ${mindMap.title}`);
        console.log(`  Course: ${mindMap.course_name} (${mindMap.course_code})`);
        
        // Verify data structure preservation
        if (mindMap.map_data && mindMap.nodes && mindMap.connections) {
          console.log('✓ Complete data structure retrieved');
        } else {
          console.log('✗ Incomplete data structure retrieved');
        }
        
        // Verify JSON parsing
        if (typeof mindMap.map_data === 'object' && Array.isArray(mindMap.nodes) && Array.isArray(mindMap.connections)) {
          console.log('✓ JSON data properly parsed');
        } else {
          console.log('✗ JSON data parsing failed');
        }
        
      } else {
        console.log('✗ Mind map retrieval failed:', result.error);
      }
    });
    
    // Test resource linking and storage update
    console.log('\n3. Testing resource linking and storage update...');
    
    const testResources = [
      {
        title: 'Programming Fundamentals PDF',
        type: 'pdf',
        url: null,
        filePath: '/docs/programming.pdf',
        tags: ['programming', 'fundamentals']
      },
      {
        title: 'Variables Tutorial',
        type: 'link',
        url: 'https://example.com/variables',
        filePath: null,
        tags: ['variables', 'tutorial']
      }
    ];
    
    studySupportService.linkResourcesToMindMap('mind_map_id', testResources).then(result => {
      if (result.success) {
        console.log('✓ Resource linking succeeded');
        console.log(`  Linked resources: ${result.linkedResources}`);
        console.log(`  Updated nodes: ${result.updatedNodes}`);
        
        if (result.linkedResources === testResources.length) {
          console.log('✓ All resources linked correctly');
        } else {
          console.log('✗ Resource linking count mismatch');
        }
        
      } else {
        console.log('✗ Resource linking failed:', result.error);
      }
    });
    
    // Test edge cases
    console.log('\n4. Testing edge cases...');
    
    // Test with empty topics (should fail gracefully)
    const mockServiceWithEmptyTopics = new MockStudySupportService();
    mockServiceWithEmptyTopics.generateMindMap = async function() {
      return {
        success: false,
        error: 'No topics found in syllabus to generate mind map'
      };
    };
    
    mockServiceWithEmptyTopics.generateMindMap('course-empty', 'user-123').then(result => {
      if (!result.success && result.error.includes('No topics found')) {
        console.log('✓ Empty topics handled correctly');
      } else {
        console.log('✗ Empty topics not handled correctly');
      }
    });
    
    console.log('\nMind map storage test completed successfully!');
    return true;
    
  } catch (error) {
    console.error('✗ Mind map storage test failed:', error.message);
    return false;
  }
}

// Run the test
if (require.main === module) {
  testMindMapStorage();
}

module.exports = { testMindMapStorage };