const fc = require('fast-check');
const StudySupportService = require('../../services/study-support-service');
const TestDatabaseConnection = require('../../database/test-connection');

/**
 * **Feature: academic-management-system, Property 25: Mind map generation consistency**
 * **Validates: Requirements 7.2**
 * 
 * Property: For any extracted syllabus topics, mind map generation should create visual representations with all topics included
 */

describe('Mind Map Generation Consistency Property Tests', () => {
  let studySupportService;
  let testDb;

  beforeAll(async () => {
    // Initialize test database
    testDb = new TestDatabaseConnection();
    await testDb.initialize();
    
    studySupportService = new StudySupportService();
  });

  afterAll(async () => {
    if (testDb) {
      await testDb.close();
    }
  });

  /**
   * Generator for syllabus data with topics
   */
  const syllabusDataArbitrary = fc.record({
    id: fc.uuid(),
    course_id: fc.uuid(),
    course_name: fc.string({ minLength: 5, maxLength: 50 }),
    course_code: fc.string({ minLength: 3, maxLength: 10 }),
    topics: fc.array(
      fc.record({
        id: fc.integer({ min: 1, max: 1000 }),
        number: fc.option(fc.string({ minLength: 1, maxLength: 5 })),
        title: fc.string({ minLength: 10, maxLength: 100 }),
        type: fc.constantFrom('introduction', 'theory', 'practical', 'exercise', 'topic', 'conclusion'),
        level: fc.integer({ min: 1, max: 4 }),
        keywords: fc.array(fc.string({ minLength: 3, max: 15 }), { minLength: 0, maxLength: 5 })
      }),
      { minLength: 1, maxLength: 30 }
    )
  });

  test('Property 25: Mind map generation includes all syllabus topics', () => {
    fc.assert(
      fc.property(syllabusDataArbitrary, (syllabusData) => {
        // Generate mind map structure
        const mindMapData = studySupportService.createMindMapStructure(syllabusData, syllabusData.topics);
        const nodes = studySupportService.generateMindMapNodes(syllabusData.topics, syllabusData);
        const connections = studySupportService.generateMindMapConnections(nodes);

        // Property: All topics should be represented in the mind map

        // 1. Mind map should have valid structure
        expect(mindMapData).toBeDefined();
        expect(mindMapData.title).toContain(syllabusData.course_name);
        expect(mindMapData.totalTopics).toBe(syllabusData.topics.length);
        expect(mindMapData.layout).toBeDefined();
        expect(mindMapData.style).toBeDefined();

        // 2. Should generate nodes for all topics plus root
        expect(nodes.length).toBe(syllabusData.topics.length + 1); // +1 for root node

        // 3. Root node should exist
        const rootNode = nodes.find(node => node.type === 'root');
        expect(rootNode).toBeDefined();
        expect(rootNode.title).toBe(syllabusData.course_name);
        expect(rootNode.level).toBe(0);

        // 4. Each topic should have a corresponding node
        syllabusData.topics.forEach(topic => {
          const correspondingNode = nodes.find(node => 
            node.data && node.data.topicId === topic.id && 
            node.title === topic.title
          );
          expect(correspondingNode).toBeDefined();
          expect(correspondingNode.level).toBe(topic.level);
          expect(correspondingNode.data.topicId).toBe(topic.id);
          expect(correspondingNode.data.keywords).toEqual(topic.keywords);
        });

        // 5. Connections should link nodes appropriately
        expect(connections.length).toBeGreaterThan(0);
        
        // Root should be connected to level 1 nodes
        const level1Nodes = nodes.filter(node => node.level === 1);
        if (level1Nodes.length > 0) {
          level1Nodes.forEach(node => {
            const connectionExists = connections.some(conn => 
              conn.source === rootNode.id && conn.target === node.id
            );
            expect(connectionExists).toBe(true);
          });
        }

        // 6. Node positions should be calculated
        nodes.forEach(node => {
          expect(node.position).toBeDefined();
          expect(typeof node.position.x).toBe('number');
          expect(typeof node.position.y).toBe('number');
        });

        // 7. Node styles should be appropriate for levels
        nodes.forEach(node => {
          if (node.type !== 'root') {
            expect(node.style).toBeDefined();
            expect(node.style.color).toBeDefined();
            expect(node.style.size).toBeDefined();
            expect(node.style.shape).toBeDefined();
          }
        });
      }),
      { numRuns: 100 }
    );
  });

  test('Property 25: Mind map maintains hierarchical consistency', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.integer({ min: 1, max: 100 }),
            title: fc.string({ minLength: 10, maxLength: 80 }),
            level: fc.integer({ min: 1, max: 4 }),
            type: fc.constantFrom('topic', 'subtopic', 'concept'),
            keywords: fc.array(fc.string({ minLength: 3, maxLength: 12 }), { maxLength: 3 })
          }),
          { minLength: 2, maxLength: 20 }
        ),
        (topics) => {
          const syllabusData = {
            course_name: 'Test Course',
            course_code: 'TEST101'
          };

          // Generate mind map nodes
          const nodes = studySupportService.generateMindMapNodes(topics, syllabusData);
          const connections = studySupportService.generateMindMapConnections(nodes);

          // Property: Hierarchical structure should be maintained

          // 1. Nodes should be properly leveled
          const nodesByLevel = {};
          nodes.forEach(node => {
            if (node.level > 0) {
              if (!nodesByLevel[node.level]) {
                nodesByLevel[node.level] = [];
              }
              nodesByLevel[node.level].push(node);
            }
          });

          // 2. Level positioning should be consistent
          Object.keys(nodesByLevel).forEach(level => {
            const levelNodes = nodesByLevel[level];
            const levelNum = parseInt(level);
            
            levelNodes.forEach(node => {
              // Y position should increase with level
              expect(node.position.y).toBe(levelNum * 150);
              
              // Node type should match level appropriately
              if (levelNum === 1) {
                expect(node.type).toBe('topic');
              } else if (levelNum === 2) {
                expect(node.type).toBe('subtopic');
              } else {
                expect(node.type).toBe('concept');
              }
            });
          });

          // 3. Connections should respect hierarchy
          connections.forEach(connection => {
            const sourceNode = nodes.find(n => n.id === connection.source);
            const targetNode = nodes.find(n => n.id === connection.target);
            
            if (sourceNode && targetNode) {
              // Target should be at a higher level than source (or root to lowest available level)
              if (sourceNode.type === 'root') {
                // Root should connect to the lowest available level
                const allLevels = nodes.filter(n => n.level > 0).map(n => n.level);
                const minLevel = Math.min(...allLevels);
                expect(targetNode.level).toBe(minLevel);
              } else {
                expect(targetNode.level).toBeGreaterThan(sourceNode.level);
              }
            }
          });

          // 4. Node distribution should be reasonable
          const levels = Object.keys(nodesByLevel).map(Number).sort();
          if (levels.length > 1) {
            // Should not have excessive gaps in levels (allow up to 3 level gap)
            for (let i = 0; i < levels.length - 1; i++) {
              expect(levels[i + 1] - levels[i]).toBeLessThanOrEqual(3);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 25: Mind map node styling is consistent with hierarchy', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.integer({ min: 1, max: 50 }),
            title: fc.string({ minLength: 8, maxLength: 60 }),
            level: fc.integer({ min: 1, max: 4 }),
            type: fc.constantFrom('introduction', 'theory', 'practical', 'topic')
          }),
          { minLength: 1, maxLength: 15 }
        ),
        (topics) => {
          const syllabusData = {
            course_name: 'Style Test Course',
            course_code: 'STYLE101'
          };

          // Generate nodes
          const nodes = studySupportService.generateMindMapNodes(topics, syllabusData);

          // Property: Node styling should be consistent with hierarchy

          // 1. Each node should have appropriate styling
          nodes.forEach(node => {
            if (node.type !== 'root') {
              expect(node.style).toBeDefined();
              expect(node.style.color).toBeDefined();
              expect(node.style.size).toBeDefined();
              expect(node.style.shape).toBeDefined();
              expect(node.style.fontSize).toBeDefined();
            }
          });

          // 2. Higher level nodes should have larger font sizes
          const nodesByLevel = {};
          nodes.forEach(node => {
            if (node.level > 0) {
              if (!nodesByLevel[node.level]) {
                nodesByLevel[node.level] = [];
              }
              nodesByLevel[node.level].push(node);
            }
          });

          const levels = Object.keys(nodesByLevel).map(Number).sort();
          for (let i = 0; i < levels.length - 1; i++) {
            const currentLevel = levels[i];
            const nextLevel = levels[i + 1];
            
            const currentLevelNodes = nodesByLevel[currentLevel];
            const nextLevelNodes = nodesByLevel[nextLevel];
            
            if (currentLevelNodes.length > 0 && nextLevelNodes.length > 0) {
              const currentFontSize = currentLevelNodes[0].style.fontSize;
              const nextFontSize = nextLevelNodes[0].style.fontSize;
              
              // Higher levels should have larger or equal font sizes
              expect(currentFontSize).toBeGreaterThanOrEqual(nextFontSize);
            }
          }

          // 3. Level 1 nodes should have specific characteristics
          const level1Nodes = nodesByLevel[1] || [];
          level1Nodes.forEach(node => {
            expect(node.style.shape).toBe('rectangle');
            expect(node.style.size).toBe('large');
          });

          // 4. Lower level nodes should have different shapes
          const lowerLevelNodes = nodes.filter(node => node.level > 1);
          lowerLevelNodes.forEach(node => {
            expect(node.style.shape).toBe('ellipse');
            expect(['medium', 'small']).toContain(node.style.size);
          });
        }
      ),
      { numRuns: 100 }
    );
  });

  test('Property 25: Mind map connections form valid graph structure', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.integer({ min: 1, max: 30 }),
            title: fc.string({ minLength: 5, maxLength: 40 }),
            level: fc.integer({ min: 1, max: 3 }),
            type: fc.constantFrom('topic', 'subtopic', 'concept')
          }),
          { minLength: 3, maxLength: 12 }
        ),
        (topics) => {
          const syllabusData = {
            course_name: 'Graph Test Course',
            course_code: 'GRAPH101'
          };

          // Generate mind map
          const nodes = studySupportService.generateMindMapNodes(topics, syllabusData);
          const connections = studySupportService.generateMindMapConnections(nodes);

          // Property: Connections should form a valid graph structure

          // 1. All connections should reference valid nodes
          connections.forEach(connection => {
            const sourceExists = nodes.some(node => node.id === connection.source);
            const targetExists = nodes.some(node => node.id === connection.target);
            
            expect(sourceExists).toBe(true);
            expect(targetExists).toBe(true);
          });

          // 2. No self-connections
          connections.forEach(connection => {
            expect(connection.source).not.toBe(connection.target);
          });

          // 3. Each connection should have proper structure
          connections.forEach(connection => {
            expect(connection.id).toBeDefined();
            expect(connection.source).toBeDefined();
            expect(connection.target).toBeDefined();
            expect(connection.type).toBe('hierarchical');
            expect(connection.style).toBeDefined();
          });

          // 4. Root node should not be a target (except in degenerate cases)
          const rootNode = nodes.find(node => node.type === 'root');
          if (rootNode && nodes.length > 1) {
            const rootAsTarget = connections.filter(conn => conn.target === rootNode.id);
            expect(rootAsTarget.length).toBe(0);
          }

          // 5. Graph should be connected (all non-root nodes reachable from root)
          if (nodes.length > 1) {
            const rootNode = nodes.find(node => node.type === 'root');
            const nonRootNodes = nodes.filter(node => node.type !== 'root');
            
            if (rootNode && nonRootNodes.length > 0) {
              // Build adjacency list
              const adjacency = {};
              connections.forEach(conn => {
                if (!adjacency[conn.source]) {
                  adjacency[conn.source] = [];
                }
                adjacency[conn.source].push(conn.target);
              });

              // BFS to check connectivity
              const visited = new Set();
              const queue = [rootNode.id];
              visited.add(rootNode.id);

              while (queue.length > 0) {
                const current = queue.shift();
                const neighbors = adjacency[current] || [];
                
                neighbors.forEach(neighbor => {
                  if (!visited.has(neighbor)) {
                    visited.add(neighbor);
                    queue.push(neighbor);
                  }
                });
              }

              // All nodes should be reachable
              expect(visited.size).toBe(nodes.length);
            }
          }
        }
      ),
      { numRuns: 100 }
    );
  });
});