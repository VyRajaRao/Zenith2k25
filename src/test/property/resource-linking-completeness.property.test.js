const fc = require('fast-check');

// Mock the database connection to avoid setup issues
jest.mock('../../database/connection', () => ({
  query: jest.fn(),
  testConnection: jest.fn().mockResolvedValue(true)
}));

const StudySupportService = require('../../services/study-support-service');

/**
 * **Feature: academic-management-system, Property 26: Resource linking completeness**
 * **Validates: Requirements 7.3**
 * 
 * Property: For any mind map node, links to relevant PDFs and online resources should be properly established
 */

describe('Resource Linking Completeness Property Tests', () => {
  let studySupportService;

  beforeAll(() => {
    studySupportService = new StudySupportService();
  });

  /**
   * Generator for mind map nodes
   */
  const mindMapNodeArbitrary = fc.record({
    id: fc.string({ minLength: 5, maxLength: 20 }),
    type: fc.constantFrom('topic', 'subtopic', 'concept'),
    title: fc.string({ minLength: 10, maxLength: 100 }),
    level: fc.integer({ min: 1, max: 4 }),
    data: fc.record({
      topicId: fc.integer({ min: 1, max: 1000 }),
      keywords: fc.array(fc.string({ minLength: 3, maxLength: 15 }), { minLength: 1, maxLength: 5 }),
      type: fc.constantFrom('introduction', 'theory', 'practical', 'exercise'),
      originalText: fc.string({ minLength: 10, maxLength: 100 })
    }),
    resources: fc.constant([])
  });

  /**
   * Generator for study resources
   */
  const studyResourceArbitrary = fc.record({
    id: fc.uuid(),
    title: fc.string({ minLength: 5, maxLength: 80 }),
    description: fc.option(fc.string({ minLength: 10, maxLength: 200 })),
    resource_type: fc.constantFrom('pdf', 'link', 'video', 'document'),
    resource_url: fc.option(fc.webUrl()),
    file_path: fc.option(fc.string({ minLength: 5, maxLength: 100 })),
    tags: fc.array(fc.string({ minLength: 3, maxLength: 20 }), { minLength: 0, maxLength: 8 })
  });

  test('Property 26: Resource linking matches nodes by keywords', () => {
    fc.assert(
      fc.property(
        fc.array(mindMapNodeArbitrary, { minLength: 1, maxLength: 10 }),
        fc.array(studyResourceArbitrary, { minLength: 1, maxLength: 15 }),
        (nodes, resources) => {
          // Link resources to nodes
          const updatedNodes = studySupportService.linkResourcesToNodes(nodes, resources);

          // Property: Resources should be linked based on keyword matching

          // 1. Should return same number of nodes
          expect(updatedNodes.length).toBe(nodes.length);

          // 2. Each node should have resources array
          updatedNodes.forEach(node => {
            expect(Array.isArray(node.resources)).toBe(true);
          });

          // 3. Linked resources should have relevant keywords or title matches
          updatedNodes.forEach((node, index) => {
            const originalNode = nodes[index];
            const nodeKeywords = originalNode.data.keywords || [];
            const nodeTitle = originalNode.title.toLowerCase();

            node.resources.forEach(linkedResource => {
              // Find the original resource
              const originalResource = resources.find(r => r.id === linkedResource.id);
              expect(originalResource).toBeDefined();

              if (originalResource) {
                const resourceTitle = originalResource.title.toLowerCase();
                const resourceTags = originalResource.tags || [];

                // Should have keyword match or title similarity
                const hasKeywordMatch = nodeKeywords.some(keyword => 
                  resourceTitle.includes(keyword.toLowerCase()) ||
                  resourceTags.some(tag => tag.toLowerCase().includes(keyword.toLowerCase()))
                );

                const hasTitleMatch = nodeTitle.includes(resourceTitle) || 
                                    resourceTitle.includes(nodeTitle);

                expect(hasKeywordMatch || hasTitleMatch).toBe(true);
              }
            });
          });

          // 4. Linked resources should have proper structure
          updatedNodes.forEach(node => {
            node.resources.forEach(resource => {
              expect(resource).toHaveProperty('id');
              expect(resource).toHaveProperty('title');
              expect(resource).toHaveProperty('type');
              expect(typeof resource.title).toBe('string');
              expect(resource.title.length).toBeGreaterThan(0);
            });
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 26: Resource linking preserves node structure', () => {
    fc.assert(
      fc.property(
        fc.array(mindMapNodeArbitrary, { minLength: 2, maxLength: 8 }),
        fc.array(studyResourceArbitrary, { minLength: 0, maxLength: 10 }),
        (originalNodes, resources) => {
          // Link resources to nodes
          const updatedNodes = studySupportService.linkResourcesToNodes(originalNodes, resources);

          // Property: Node structure should be preserved during resource linking

          // 1. Same number of nodes
          expect(updatedNodes.length).toBe(originalNodes.length);

          // 2. All original properties preserved
          updatedNodes.forEach((updatedNode, index) => {
            const originalNode = originalNodes[index];

            expect(updatedNode.id).toBe(originalNode.id);
            expect(updatedNode.type).toBe(originalNode.type);
            expect(updatedNode.title).toBe(originalNode.title);
            expect(updatedNode.level).toBe(originalNode.level);
            expect(updatedNode.data).toEqual(originalNode.data);
          });

          // 3. Resources property added to all nodes
          updatedNodes.forEach(node => {
            expect(node).toHaveProperty('resources');
            expect(Array.isArray(node.resources)).toBe(true);
          });

          // 4. No duplicate resources in same node
          updatedNodes.forEach(node => {
            const resourceIds = node.resources.map(r => r.id);
            const uniqueIds = new Set(resourceIds);
            expect(uniqueIds.size).toBe(resourceIds.length);
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 26: Resource linking handles edge cases correctly', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          // Empty nodes array
          fc.constant([]),
          // Empty resources array
          fc.tuple(
            fc.array(mindMapNodeArbitrary, { minLength: 1, maxLength: 5 }),
            fc.constant([])
          ),
          // Nodes with no keywords
          fc.tuple(
            fc.array(
              fc.record({
                ...mindMapNodeArbitrary.value,
                data: fc.record({
                  topicId: fc.integer({ min: 1, max: 100 }),
                  keywords: fc.constant([]),
                  type: fc.constantFrom('introduction', 'theory'),
                  originalText: fc.string({ minLength: 5, maxLength: 50 })
                })
              }),
              { minLength: 1, maxLength: 3 }
            ),
            fc.array(studyResourceArbitrary, { minLength: 1, maxLength: 5 })
          )
        ),
        (testCase) => {
          let nodes, resources;

          if (Array.isArray(testCase)) {
            // Empty nodes case
            nodes = testCase;
            resources = [];
          } else if (Array.isArray(testCase[0])) {
            // Tuple case
            [nodes, resources] = testCase;
          } else {
            // Should not happen, but handle gracefully
            nodes = [];
            resources = [];
          }

          // Property: Edge cases should be handled gracefully

          // Should not throw errors
          expect(() => {
            const result = studySupportService.linkResourcesToNodes(nodes, resources);
            
            // 1. Should return array
            expect(Array.isArray(result)).toBe(true);
            
            // 2. Should return same number of nodes
            expect(result.length).toBe(nodes.length);
            
            // 3. Each node should have resources array (even if empty)
            result.forEach(node => {
              expect(Array.isArray(node.resources)).toBe(true);
            });

          }).not.toThrow();
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 26: Resource type mapping is preserved', () => {
    fc.assert(
      fc.property(
        fc.array(mindMapNodeArbitrary, { minLength: 1, maxLength: 5 }),
        fc.array(studyResourceArbitrary, { minLength: 1, maxLength: 8 }),
        (nodes, resources) => {
          // Link resources to nodes
          const updatedNodes = studySupportService.linkResourcesToNodes(nodes, resources);

          // Property: Resource type information should be preserved

          updatedNodes.forEach(node => {
            node.resources.forEach(linkedResource => {
              // Find original resource
              const originalResource = resources.find(r => r.id === linkedResource.id);
              expect(originalResource).toBeDefined();

              if (originalResource) {
                // Type should be preserved
                expect(linkedResource.type).toBe(originalResource.resource_type);

                // URL should be preserved if exists
                if (originalResource.resource_url) {
                  expect(linkedResource.url).toBe(originalResource.resource_url);
                }

                // File path should be preserved if exists
                if (originalResource.file_path) {
                  expect(linkedResource.filePath).toBe(originalResource.file_path);
                }

                // Title should be preserved
                expect(linkedResource.title).toBe(originalResource.title);
              }
            });
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 26: Keyword matching is case-insensitive', () => {
    fc.assert(
      fc.property(
        fc.array(fc.string({ minLength: 3, maxLength: 15 }), { minLength: 1, maxLength: 5 }),
        fc.string({ minLength: 5, maxLength: 50 }),
        (keywords, baseTitle) => {
          // Create node with keywords
          const node = {
            id: 'test_node',
            type: 'topic',
            title: baseTitle,
            level: 1,
            data: {
              topicId: 1,
              keywords: keywords,
              type: 'theory',
              originalText: baseTitle
            },
            resources: []
          };

          // Create resources with keywords in different cases
          const resources = keywords.map((keyword, index) => ({
            id: `resource_${index}`,
            title: index % 2 === 0 ? keyword.toUpperCase() : keyword.toLowerCase(),
            resource_type: 'pdf',
            tags: []
          }));

          // Property: Keyword matching should be case-insensitive

          const updatedNodes = studySupportService.linkResourcesToNodes([node], resources);
          const updatedNode = updatedNodes[0];

          // Should link resources regardless of case
          if (keywords.length > 0 && resources.length > 0) {
            expect(updatedNode.resources.length).toBeGreaterThan(0);
          }

          // Each linked resource should have case-insensitive keyword match
          updatedNode.resources.forEach(linkedResource => {
            const hasMatch = keywords.some(keyword => 
              linkedResource.title.toLowerCase().includes(keyword.toLowerCase())
            );
            expect(hasMatch).toBe(true);
          });
        }
      ),
      { numRuns: 100 }
    );
  });
});