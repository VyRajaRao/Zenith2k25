const fc = require('fast-check');

// Mock the database connection to avoid setup issues
jest.mock('../../database/connection', () => ({
  query: jest.fn(),
  testConnection: jest.fn().mockResolvedValue(true),
  close: jest.fn().mockResolvedValue(true)
}));

// Mock the test setup to prevent database connection attempts
jest.mock('../setup', () => {});

const StudySupportService = require('../../services/study-support-service');

/**
 * **Feature: academic-management-system, Property 28: Mind map storage completeness**
 * **Validates: Requirements 7.5**
 * 
 * Property: For any generated mind map, it should be stored in the database along with all associated resources
 */

describe('Mind Map Storage Completeness Property Tests', () => {
  let studySupportService;
  let mockDb;

  beforeAll(() => {
    studySupportService = new StudySupportService();
    mockDb = require('../../database/connection');
  });

  beforeEach(() => {
    // Reset mock calls
    mockDb.query.mockClear();
  });

  /**
   * Generator for mind map data
   */
  const mindMapDataArbitrary = fc.record({
    courseId: fc.uuid(),
    userId: fc.uuid(),
    syllabus: fc.record({
      id: fc.uuid(),
      course_name: fc.string({ minLength: 5, maxLength: 50 }),
      course_code: fc.string({ minLength: 3, maxLength: 10 }),
      topics: fc.array(
        fc.record({
          id: fc.integer({ min: 1, max: 100 }),
          title: fc.string({ minLength: 10, maxLength: 80 }),
          level: fc.integer({ min: 1, max: 3 }),
          type: fc.constantFrom('introduction', 'theory', 'practical'),
          keywords: fc.array(fc.string({ minLength: 3, maxLength: 15 }), { maxLength: 5 })
        }),
        { minLength: 1, maxLength: 15 }
      )
    })
  });

  test('Property 28: Mind map generation stores complete data structure', async () => {
    await fc.assert(
      fc.asyncProperty(mindMapDataArbitrary, async (testData) => {
        const { courseId, userId, syllabus } = testData;

        // Create realistic mind map data that the service would generate
        const expectedMindMapData = {
          title: `${syllabus.course_name} Mind Map`,
          courseCode: syllabus.course_code,
          courseName: syllabus.course_name,
          totalTopics: syllabus.topics.length,
          levels: {},
          categories: {},
          layout: { type: 'hierarchical', direction: 'top-down' },
          style: { theme: 'academic' },
          createdAt: expect.any(String)
        };

        // Generate expected nodes (root + topic nodes)
        const expectedNodesCount = syllabus.topics.length + 1; // +1 for root node
        
        // Mock database responses with realistic data
        mockDb.query
          .mockResolvedValueOnce({ 
            rows: [{ 
              id: 'mind_map_id',
              course_id: courseId,
              title: `${syllabus.course_name} Mind Map`,
              syllabus_id: syllabus.id,
              map_data: JSON.stringify(expectedMindMapData),
              nodes: JSON.stringify([]), // Will be populated by service
              connections: JSON.stringify([]),
              created_by: userId,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            }]
          }); // Insert mind map

        // Mock getSyllabus method to return the test syllabus
        studySupportService.getSyllabus = jest.fn().mockResolvedValue({
          success: true,
          syllabus: syllabus
        });

        // Property: Mind map generation should store complete data structure

        const result = await studySupportService.generateMindMap(courseId, userId);

        // 1. Should succeed when syllabus has topics
        expect(result.success).toBe(true);
        expect(result.mindMap).toBeDefined();

        // 2. Should call getSyllabus
        expect(studySupportService.getSyllabus).toHaveBeenCalledWith(courseId);

        // 3. Should insert mind map with all required fields
        expect(mockDb.query).toHaveBeenCalledWith(
          expect.stringContaining('INSERT INTO mind_maps'),
          expect.arrayContaining([
            courseId,
            expect.stringContaining('Mind Map'),
            syllabus.id,
            expect.any(String), // map_data JSON
            expect.any(String), // nodes JSON
            expect.any(String), // connections JSON
            userId
          ])
        );

        // 4. Should return complete mind map structure
        expect(result.mindMap.course_id).toBe(courseId);
        expect(result.mindMap.created_by).toBe(userId);
        expect(result.mindMap.syllabus_id).toBe(syllabus.id);
        expect(result.mindMap.map_data).toBeDefined();
        expect(result.mindMap.nodes).toBeDefined();
        expect(result.mindMap.connections).toBeDefined();

        // 5. Should include metadata about generation
        expect(result.topicsCount).toBe(syllabus.topics.length);
        expect(result.nodesCount).toBe(expectedNodesCount);
        expect(result.connectionsCount).toBeGreaterThanOrEqual(0);

        // 6. Verify mind map data structure completeness
        const mapData = result.mindMap.map_data;
        expect(mapData.title).toContain(syllabus.course_name);
        expect(mapData.totalTopics).toBe(syllabus.topics.length);
        expect(mapData.layout).toBeDefined();
        expect(mapData.style).toBeDefined();
      }),
      { numRuns: 50 }
    );
  });

  test('Property 28: Mind map storage preserves all node information', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(
          fc.record({
            title: fc.string({ minLength: 8, maxLength: 60 }).filter(s => s.trim().length >= 8),
            level: fc.integer({ min: 1, max: 4 }),
            type: fc.constantFrom('introduction', 'theory', 'practical'),
            keywords: fc.array(
              fc.string({ minLength: 3, maxLength: 12 }).filter(s => s.trim().length > 2),
              { maxLength: 4 }
            )
          }),
          { minLength: 2, maxLength: 10 }
        ).map(topics => topics.map((topic, index) => ({ ...topic, id: index + 1 }))),
        async (topics) => {
          // Process topics to match how the service would create them
          const processedTopics = topics.map(topic => ({
            ...topic,
            keywords: studySupportService.extractKeywords(topic.title),
            type: studySupportService.classifyTopicType(topic.title)
          }));

          const syllabusData = {
            id: 'syllabus_id',
            course_name: 'Test Course',
            course_code: 'TEST101',
            course_id: 'course_id',
            topics: processedTopics
          };

          // Property: All node information should be preserved in storage

          // Generate mind map components using the service methods
          const mindMapData = studySupportService.createMindMapStructure(syllabusData, processedTopics);
          const nodes = studySupportService.generateMindMapNodes(processedTopics, syllabusData);
          const connections = studySupportService.generateMindMapConnections(nodes);

          // Verify all topics are represented in nodes (excluding root node)
          const topicNodes = nodes.filter(node => node.type !== 'root');
          expect(topicNodes.length).toBe(processedTopics.length);

          // Verify each topic has corresponding node with complete information
          processedTopics.forEach(topic => {
            const correspondingNode = topicNodes.find(node => 
              node.data && node.data.topicId === topic.id
            );
            
            expect(correspondingNode).toBeDefined();
            expect(correspondingNode.title).toBe(topic.title);
            expect(correspondingNode.level).toBe(topic.level);
            
            // Keywords should match what was processed
            expect(correspondingNode.data.keywords).toEqual(topic.keywords);
            
            // Type should match what was processed
            expect(correspondingNode.data.type).toBe(topic.type);
            
            // Note: Node type is determined by service logic, not directly from topic type
            // The service uses getNodeTypeForTopic() which maps based on level:
            // level 1 -> 'topic', level 2 -> 'subtopic', level 3+ -> 'concept'
            const expectedNodeType = topic.level === 1 ? 'topic' : 
                                   topic.level === 2 ? 'subtopic' : 'concept';
            expect(correspondingNode.type).toBe(expectedNodeType);
            
            // Verify node has all required properties for storage
            expect(correspondingNode.id).toBeDefined();
            expect(correspondingNode.position).toBeDefined();
            expect(correspondingNode.style).toBeDefined();
            expect(correspondingNode.resources).toBeDefined();
          });

          // Verify mind map data structure completeness
          expect(mindMapData.title).toContain(syllabusData.course_name);
          expect(mindMapData.totalTopics).toBe(processedTopics.length);
          expect(mindMapData.layout).toBeDefined();
          expect(mindMapData.style).toBeDefined();
          expect(mindMapData.levels).toBeDefined();
          expect(mindMapData.categories).toBeDefined();

          // Verify connections reference valid nodes
          connections.forEach(connection => {
            const sourceExists = nodes.some(node => node.id === connection.source);
            const targetExists = nodes.some(node => node.id === connection.target);
            expect(sourceExists).toBe(true);
            expect(targetExists).toBe(true);
            
            // Verify connection has complete structure
            expect(connection.id).toBeDefined();
            expect(connection.type).toBeDefined();
            expect(connection.style).toBeDefined();
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 28: Mind map retrieval returns complete stored data', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          courseId: fc.uuid(),
          mindMapData: fc.record({
            title: fc.string({ minLength: 10, maxLength: 50 }),
            totalTopics: fc.integer({ min: 1, max: 20 }),
            layout: fc.record({
              type: fc.constant('hierarchical'),
              direction: fc.constant('top-down')
            })
          }),
          nodes: fc.array(
            fc.record({
              id: fc.string({ minLength: 5, maxLength: 20 }),
              type: fc.constantFrom('root', 'topic', 'subtopic', 'concept'),
              title: fc.string({ minLength: 5, maxLength: 40 }),
              level: fc.integer({ min: 0, max: 3 })
            }),
            { minLength: 1, maxLength: 8 }
          ),
          connections: fc.array(
            fc.record({
              id: fc.string({ minLength: 5, maxLength: 25 }),
              source: fc.string({ minLength: 5, maxLength: 20 }),
              target: fc.string({ minLength: 5, maxLength: 20 }),
              type: fc.constant('hierarchical')
            }),
            { minLength: 0, maxLength: 10 }
          )
        }),
        async (testData) => {
          const { courseId, mindMapData, nodes, connections } = testData;

          // Clear previous mocks
          mockDb.query.mockClear();

          // Mock database response for mind map retrieval
          mockDb.query.mockResolvedValueOnce({
            rows: [{
              id: 'mind_map_id',
              course_id: courseId,
              title: mindMapData.title,
              syllabus_id: 'syllabus_id',
              map_data: JSON.stringify(mindMapData),
              nodes: JSON.stringify(nodes),
              connections: JSON.stringify(connections),
              course_name: 'Test Course',
              course_code: 'TEST101',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            }]
          });

          // Property: Mind map retrieval should return complete stored data

          const result = await studySupportService.getMindMap(courseId);

          // 1. Should succeed
          expect(result.success).toBe(true);
          expect(result.mindMap).toBeDefined();

          // 2. Should query database correctly
          expect(mockDb.query).toHaveBeenCalledWith(
            expect.stringContaining('SELECT mm.*, c.name as course_name, c.code as course_code'),
            [courseId]
          );

          // 3. Should return complete mind map structure
          const retrievedMindMap = result.mindMap;
          expect(retrievedMindMap.course_id).toBe(courseId);
          expect(retrievedMindMap.title).toBe(mindMapData.title);
          
          // 4. Should properly parse JSON fields
          expect(retrievedMindMap.map_data).toEqual(mindMapData);
          expect(retrievedMindMap.nodes).toEqual(nodes);
          expect(retrievedMindMap.connections).toEqual(connections);

          // 5. Should include course information
          expect(retrievedMindMap.course_name).toBe('Test Course');
          expect(retrievedMindMap.course_code).toBe('TEST101');

          // 6. Verify all stored data is preserved
          expect(retrievedMindMap.id).toBe('mind_map_id');
          expect(retrievedMindMap.syllabus_id).toBe('syllabus_id');
          expect(retrievedMindMap.created_at).toBeDefined();
          expect(retrievedMindMap.updated_at).toBeDefined();
        }
      ),
      { numRuns: 50 }
    );
  });

  test('Property 28: Resource linking updates mind map storage', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.record({
          mindMapId: fc.uuid(),
          courseId: fc.uuid(),
          resources: fc.array(
            fc.record({
              title: fc.string({ minLength: 5, maxLength: 40 }),
              description: fc.option(fc.string({ minLength: 10, maxLength: 100 })),
              type: fc.constantFrom('pdf', 'link', 'video', 'document'),
              url: fc.option(fc.webUrl()),
              filePath: fc.option(fc.string({ minLength: 5, maxLength: 50 })),
              tags: fc.array(fc.string({ minLength: 3, maxLength: 15 }), { maxLength: 5 })
            }),
            { minLength: 1, maxLength: 3 } // Reduced to avoid too many mock calls
          ),
          nodes: fc.array(
            fc.record({
              id: fc.string({ minLength: 5, maxLength: 20 }),
              type: fc.constantFrom('topic', 'subtopic', 'concept'),
              title: fc.string({ minLength: 8, maxLength: 50 }),
              data: fc.record({
                keywords: fc.array(fc.string({ minLength: 3, maxLength: 12 }), { maxLength: 3 })
              })
            }),
            { minLength: 1, maxLength: 3 }
          )
        }),
        async (testData) => {
          const { mindMapId, courseId, resources, nodes } = testData;

          // Clear previous mocks
          mockDb.query.mockClear();

          // Mock database responses in sequence
          mockDb.query
            .mockResolvedValueOnce({ 
              rows: [{ 
                id: mindMapId, 
                nodes: JSON.stringify(nodes), 
                course_id: courseId 
              }] 
            }); // Get mind map

          // Mock resource insertion for each resource
          resources.forEach((resource, index) => {
            mockDb.query.mockResolvedValueOnce({ 
              rows: [{ 
                id: `resource_${index + 1}`,
                title: resource.title,
                description: resource.description || '',
                resource_type: resource.type || 'link',
                resource_url: resource.url || null,
                file_path: resource.filePath || null,
                tags: JSON.stringify(resource.tags || [])
              }] 
            });
          });

          // Mock mind map update
          mockDb.query.mockResolvedValueOnce({ rows: [] });

          // Property: Resource linking should update mind map storage

          const result = await studySupportService.linkResourcesToMindMap(mindMapId, resources);

          // 1. Should succeed
          expect(result.success).toBe(true);

          // 2. Should query mind map first
          expect(mockDb.query).toHaveBeenNthCalledWith(1,
            'SELECT id, nodes, course_id FROM mind_maps WHERE id = $1',
            [mindMapId]
          );

          // 3. Should insert each resource
          resources.forEach((resource, index) => {
            expect(mockDb.query).toHaveBeenCalledWith(
              expect.stringContaining('INSERT INTO study_resources'),
              expect.arrayContaining([
                courseId,
                resource.title,
                resource.description || '',
                resource.type || 'link',
                resource.url || null,
                resource.filePath || null,
                JSON.stringify(resource.tags || [])
              ])
            );
          });

          // 4. Should update mind map with linked resources
          expect(mockDb.query).toHaveBeenCalledWith(
            'UPDATE mind_maps SET nodes = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
            [expect.any(String), mindMapId]
          );

          // 5. Should return linking statistics
          expect(result.linkedResources).toBe(resources.length);
          expect(result.updatedNodes).toBe(nodes.length);
        }
      ),
      { numRuns: 30 } // Reduced runs to avoid mock complexity
    );
  });

  test('Property 28: Mind map storage handles edge cases correctly', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          // Empty topics
          fc.record({
            courseId: fc.uuid(),
            userId: fc.uuid(),
            syllabus: fc.record({
              id: fc.uuid(),
              course_name: fc.string({ minLength: 5, maxLength: 30 }),
              course_code: fc.string({ minLength: 3, maxLength: 8 }),
              topics: fc.constant([])
            })
          }),
          // Missing syllabus
          fc.record({
            courseId: fc.uuid(),
            userId: fc.uuid(),
            syllabus: fc.constant(null)
          })
        ),
        async (testCase) => {
          const { courseId, userId, syllabus } = testCase;

          // Clear previous mocks
          mockDb.query.mockClear();

          // Property: Edge cases should be handled gracefully

          if (!syllabus) {
            // Mock getSyllabus to return failure
            studySupportService.getSyllabus = jest.fn().mockResolvedValue({
              success: false,
              error: 'Syllabus not found for this course'
            });

            const result = await studySupportService.generateMindMap(courseId, userId);
            
            expect(result.success).toBe(false);
            expect(result.error).toBe('Syllabus not found for this course');
          } else if (syllabus.topics.length === 0) {
            // Mock getSyllabus to return empty topics
            studySupportService.getSyllabus = jest.fn().mockResolvedValue({
              success: true,
              syllabus: syllabus
            });

            const result = await studySupportService.generateMindMap(courseId, userId);
            
            expect(result.success).toBe(false);
            expect(result.error).toBe('No topics found in syllabus to generate mind map');
          }
        }
      ),
      { numRuns: 50 }
    );
  });
});