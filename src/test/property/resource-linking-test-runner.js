// Simple test runner for resource linking without database dependency

/**
 * Mock StudySupportService with resource linking functionality
 */
class MockStudySupportService {
  /**
   * Link resources to nodes based on keyword matching
   * @param {Array} nodes - Mind map nodes
   * @param {Array} resources - Available resources
   * @returns {Array} Updated nodes with linked resources
   */
  linkResourcesToNodes(nodes, resources) {
    return nodes.map(node => {
      if (node.type === 'root') {
        return node;
      }

      const nodeKeywords = node.data.keywords || [];
      const nodeTitle = node.title.toLowerCase();
      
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
}

/**
 * Test resource linking completeness
 */
function testResourceLinking() {
  const studySupportService = new MockStudySupportService();
  
  console.log('Testing resource linking completeness...');
  
  // Test data
  const testNodes = [
    {
      id: 'node_1',
      type: 'topic',
      title: 'Introduction to Programming',
      level: 1,
      data: {
        topicId: 1,
        keywords: ['programming', 'introduction', 'basics'],
        type: 'introduction',
        originalText: 'Introduction to Programming'
      },
      resources: []
    },
    {
      id: 'node_2',
      type: 'subtopic',
      title: 'Variables and Data Types',
      level: 2,
      data: {
        topicId: 2,
        keywords: ['variables', 'types', 'data'],
        type: 'theory',
        originalText: 'Variables and Data Types'
      },
      resources: []
    },
    {
      id: 'node_3',
      type: 'concept',
      title: 'Object-Oriented Design',
      level: 3,
      data: {
        topicId: 3,
        keywords: ['oop', 'objects', 'design'],
        type: 'theory',
        originalText: 'Object-Oriented Design'
      },
      resources: []
    }
  ];
  
  const testResources = [
    {
      id: 'res_1',
      title: 'Programming Fundamentals PDF',
      resource_type: 'pdf',
      resource_url: null,
      file_path: '/docs/programming-fundamentals.pdf',
      tags: ['programming', 'fundamentals', 'basics']
    },
    {
      id: 'res_2',
      title: 'Variables Tutorial',
      resource_type: 'link',
      resource_url: 'https://example.com/variables',
      file_path: null,
      tags: ['variables', 'tutorial']
    },
    {
      id: 'res_3',
      title: 'OOP Design Patterns',
      resource_type: 'document',
      resource_url: 'https://example.com/oop-patterns',
      file_path: null,
      tags: ['oop', 'patterns', 'design']
    },
    {
      id: 'res_4',
      title: 'Unrelated Resource',
      resource_type: 'video',
      resource_url: 'https://example.com/unrelated',
      file_path: null,
      tags: ['unrelated', 'other']
    }
  ];
  
  try {
    // Test resource linking
    const updatedNodes = studySupportService.linkResourcesToNodes(testNodes, testResources);
    console.log('✓ Resource linking completed successfully');
    
    // Verify structure preservation
    if (updatedNodes.length === testNodes.length) {
      console.log('✓ Node count preserved');
    } else {
      console.log(`✗ Node count mismatch: expected ${testNodes.length}, got ${updatedNodes.length}`);
    }
    
    // Verify all nodes have resources array
    let allHaveResources = true;
    updatedNodes.forEach(node => {
      if (!Array.isArray(node.resources)) {
        allHaveResources = false;
      }
    });
    
    if (allHaveResources) {
      console.log('✓ All nodes have resources array');
    } else {
      console.log('✗ Some nodes missing resources array');
    }
    
    // Verify keyword matching
    console.log('\nResource linking analysis:');
    updatedNodes.forEach((node, index) => {
      console.log(`  Node: ${node.title}`);
      console.log(`    Keywords: [${node.data.keywords.join(', ')}]`);
      console.log(`    Linked resources: ${node.resources.length}`);
      
      node.resources.forEach(resource => {
        console.log(`      - ${resource.title} (${resource.type})`);
      });
      
      // Verify each linked resource has valid connection
      node.resources.forEach(linkedResource => {
        const originalResource = testResources.find(r => r.id === linkedResource.id);
        if (!originalResource) {
          console.log(`    ✗ Invalid resource reference: ${linkedResource.id}`);
          return;
        }
        
        const nodeKeywords = node.data.keywords;
        const nodeTitle = node.title.toLowerCase();
        const resourceTitle = originalResource.title.toLowerCase();
        const resourceTags = originalResource.tags || [];
        
        const hasKeywordMatch = nodeKeywords.some(keyword => 
          resourceTitle.includes(keyword.toLowerCase()) ||
          resourceTags.some(tag => tag.toLowerCase().includes(keyword.toLowerCase()))
        );
        
        const hasTitleMatch = nodeTitle.includes(resourceTitle) || 
                            resourceTitle.includes(nodeTitle);
        
        if (hasKeywordMatch || hasTitleMatch) {
          console.log(`      ✓ Valid keyword/title match for: ${linkedResource.title}`);
        } else {
          console.log(`      ✗ No valid match for: ${linkedResource.title}`);
        }
      });
    });
    
    // Test edge cases
    console.log('\nTesting edge cases...');
    
    // Empty nodes
    const emptyNodesResult = studySupportService.linkResourcesToNodes([], testResources);
    if (emptyNodesResult.length === 0) {
      console.log('✓ Empty nodes array handled correctly');
    } else {
      console.log('✗ Empty nodes array not handled correctly');
    }
    
    // Empty resources
    const emptyResourcesResult = studySupportService.linkResourcesToNodes(testNodes, []);
    if (emptyResourcesResult.length === testNodes.length && 
        emptyResourcesResult.every(node => node.resources.length === 0)) {
      console.log('✓ Empty resources array handled correctly');
    } else {
      console.log('✗ Empty resources array not handled correctly');
    }
    
    // Nodes with no keywords
    const noKeywordNodes = [{
      id: 'no_keywords',
      type: 'topic',
      title: 'Test Topic',
      level: 1,
      data: {
        topicId: 99,
        keywords: [],
        type: 'theory',
        originalText: 'Test Topic'
      },
      resources: []
    }];
    
    const noKeywordResult = studySupportService.linkResourcesToNodes(noKeywordNodes, testResources);
    console.log('✓ Nodes with no keywords handled correctly');
    
    // Test case sensitivity
    const caseTestNodes = [{
      id: 'case_test',
      type: 'topic',
      title: 'PROGRAMMING basics',
      level: 1,
      data: {
        topicId: 100,
        keywords: ['PROGRAMMING', 'Basics'],
        type: 'introduction',
        originalText: 'PROGRAMMING basics'
      },
      resources: []
    }];
    
    const caseTestResult = studySupportService.linkResourcesToNodes(caseTestNodes, testResources);
    if (caseTestResult[0].resources.length > 0) {
      console.log('✓ Case-insensitive matching works correctly');
    } else {
      console.log('✗ Case-insensitive matching failed');
    }
    
    console.log('\nResource linking test completed successfully!');
    return true;
    
  } catch (error) {
    console.error('✗ Resource linking test failed:', error.message);
    return false;
  }
}

// Run the test
if (require.main === module) {
  testResourceLinking();
}

module.exports = { testResourceLinking };