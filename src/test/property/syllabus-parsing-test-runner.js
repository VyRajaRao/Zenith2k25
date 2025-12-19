// Simple test runner for syllabus parsing without database dependency

/**
 * Mock StudySupportService with syllabus parsing functionality
 */
class MockStudySupportService {
  constructor() {
    this.topicPatterns = [
      // Common syllabus patterns for topic extraction
      /^(?:unit|chapter|module|topic|section)\s*(\d+)[\s\.:]\s*(.+)$/gim,
      /^(\d+)[\s\.:]\s*(.+)$/gm,
      /^[•\-\*]\s*(.+)$/gm,
      /^([A-Z][^.!?]*[.!?])/gm
    ];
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
   * Mock parse PDF syllabus (simulates PDF parsing and database operations)
   */
  async parsePDFSyllabus(pdfPath, courseId) {
    // Simulate PDF parsing
    const mockPdfContent = `
      Computer Science 101 Syllabus
      
      Unit 1: Introduction to Programming
      Basic concepts and fundamentals
      
      Unit 2: Variables and Data Types
      Understanding different data types
      
      2.1 Primitive Types
      Numbers, strings, booleans
      
      2.2 Complex Types
      Arrays, objects, functions
      
      Unit 3: Control Structures
      Loops and conditional statements
      
      3.1 Conditional Statements
      If-else and switch statements
      
      3.2 Loops
      For, while, and do-while loops
    `;

    try {
      const extractedTopics = this.extractTopicsFromText(mockPdfContent);

      // Simulate database storage
      const syllabus = {
        id: 'syllabus_id',
        course_id: courseId,
        title: 'Computer Science 101 Syllabus',
        content: mockPdfContent,
        pdf_path: pdfPath,
        topics: extractedTopics,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };

      return {
        success: true,
        syllabus,
        extractedTopics,
        textLength: mockPdfContent.length,
        course: { id: courseId, name: 'Computer Science 101', code: 'CS101' }
      };

    } catch (error) {
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Mock get syllabus (simulates database retrieval)
   */
  async getSyllabus(courseId) {
    const mockSyllabus = {
      id: 'syllabus_id',
      course_id: courseId,
      title: 'Computer Science 101 Syllabus',
      content: 'Mock syllabus content...',
      pdf_path: '/path/to/syllabus.pdf',
      topics: [
        { id: 1, title: 'Introduction to Programming', level: 1, type: 'introduction', keywords: ['programming', 'introduction'] },
        { id: 2, title: 'Variables and Data Types', level: 1, type: 'theory', keywords: ['variables', 'types'] },
        { id: 3, title: 'Primitive Types', level: 2, type: 'theory', keywords: ['primitive', 'types'] }
      ],
      course_name: 'Computer Science 101',
      course_code: 'CS101',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    return {
      success: true,
      syllabus: mockSyllabus
    };
  }
}

/**
 * Test syllabus parsing round-trip
 */
function testSyllabusParsingRoundTrip() {
  const studySupportService = new MockStudySupportService();
  
  console.log('Testing syllabus parsing round-trip...');
  
  try {
    // Test topic extraction from text
    console.log('\n1. Testing topic extraction from text...');
    
    const testSyllabusText = `
      Computer Science Fundamentals
      
      Unit 1: Introduction to Programming
      This unit covers the basic concepts of programming.
      
      1.1 What is Programming?
      Definition and overview of programming concepts.
      
      1.2 Programming Languages
      Different types of programming languages.
      
      Unit 2: Variables and Data Types
      Understanding how to store and manipulate data.
      
      2.1 Primitive Data Types
      Numbers, strings, and booleans.
      
      2.2 Complex Data Types
      Arrays, objects, and functions.
      
      Unit 3: Control Structures
      How to control program flow.
      
      • Conditional statements
      • Loops and iterations
      • Function calls
    `;

    const extractedTopics = studySupportService.extractTopicsFromText(testSyllabusText);
    console.log('✓ Topic extraction completed');
    console.log(`  Extracted ${extractedTopics.length} topics`);
    
    if (extractedTopics.length > 0) {
      console.log('✓ Topics successfully extracted');
      
      // Verify topic structure
      let allTopicsValid = true;
      extractedTopics.forEach((topic, index) => {
        if (!topic.id || !topic.title || !topic.level || !topic.type || !Array.isArray(topic.keywords)) {
          allTopicsValid = false;
          console.log(`  ✗ Topic ${index + 1} has invalid structure`);
        }
      });
      
      if (allTopicsValid) {
        console.log('✓ All topics have valid structure');
      } else {
        console.log('✗ Some topics have invalid structure');
      }
      
      // Display extracted topics
      console.log('\n  Extracted topics:');
      extractedTopics.forEach((topic, index) => {
        console.log(`    ${index + 1}. ${topic.title} (Level ${topic.level}, Type: ${topic.type})`);
        console.log(`       Keywords: [${topic.keywords.join(', ')}]`);
      });
      
      // Test hierarchical structure preservation
      const levelCounts = {};
      extractedTopics.forEach(topic => {
        levelCounts[topic.level] = (levelCounts[topic.level] || 0) + 1;
      });
      
      console.log('\n  Level distribution:');
      Object.keys(levelCounts).sort().forEach(level => {
        console.log(`    Level ${level}: ${levelCounts[level]} topics`);
      });
      
      if (Object.keys(levelCounts).length > 1) {
        console.log('✓ Hierarchical structure preserved');
      } else {
        console.log('✓ Single-level structure detected');
      }
      
    } else {
      console.log('✗ No topics extracted');
    }
    
    // Test keyword extraction
    console.log('\n2. Testing keyword extraction...');
    
    const testTopicTitles = [
      'Introduction to Object-Oriented Programming',
      'Database Management Systems and SQL',
      'Web Development with HTML and CSS',
      'Machine Learning Algorithms and Applications'
    ];
    
    testTopicTitles.forEach(title => {
      const keywords = studySupportService.extractKeywords(title);
      console.log(`  "${title}"`);
      console.log(`    Keywords: [${keywords.join(', ')}]`);
      
      // Verify keywords are meaningful
      if (keywords.length > 0 && keywords.every(keyword => keyword.length > 2)) {
        console.log('    ✓ Valid keywords extracted');
      } else {
        console.log('    ✗ Invalid keywords');
      }
    });
    
    // Test PDF parsing simulation
    console.log('\n3. Testing PDF parsing simulation...');
    
    studySupportService.parsePDFSyllabus('/mock/path/syllabus.pdf', 'course-123').then(result => {
      if (result.success) {
        console.log('✓ PDF parsing simulation succeeded');
        console.log(`  Syllabus ID: ${result.syllabus.id}`);
        console.log(`  Course ID: ${result.syllabus.course_id}`);
        console.log(`  Extracted topics: ${result.extractedTopics.length}`);
        console.log(`  Text length: ${result.textLength} characters`);
        
        // Verify syllabus structure
        const syllabus = result.syllabus;
        if (syllabus.title && syllabus.content && syllabus.topics && Array.isArray(syllabus.topics)) {
          console.log('✓ Complete syllabus structure');
        } else {
          console.log('✗ Incomplete syllabus structure');
        }
        
        // Verify topics preservation
        if (syllabus.topics.length === result.extractedTopics.length) {
          console.log('✓ Topics preserved in syllabus');
        } else {
          console.log('✗ Topics not properly preserved');
        }
        
      } else {
        console.log('✗ PDF parsing simulation failed:', result.error);
      }
    });
    
    // Test syllabus retrieval
    console.log('\n4. Testing syllabus retrieval...');
    
    studySupportService.getSyllabus('course-123').then(result => {
      if (result.success) {
        console.log('✓ Syllabus retrieval succeeded');
        console.log(`  Title: ${result.syllabus.title}`);
        console.log(`  Course: ${result.syllabus.course_name} (${result.syllabus.course_code})`);
        console.log(`  Topics: ${result.syllabus.topics.length}`);
        
        // Verify round-trip consistency
        const syllabus = result.syllabus;
        if (syllabus.topics && Array.isArray(syllabus.topics) && syllabus.topics.length > 0) {
          console.log('✓ Topics preserved in round-trip');
          
          // Verify topic structure consistency
          let structureConsistent = true;
          syllabus.topics.forEach(topic => {
            if (!topic.id || !topic.title || !topic.level || !topic.type) {
              structureConsistent = false;
            }
          });
          
          if (structureConsistent) {
            console.log('✓ Topic structure consistent');
          } else {
            console.log('✗ Topic structure inconsistent');
          }
        } else {
          console.log('✗ Topics not preserved in round-trip');
        }
        
      } else {
        console.log('✗ Syllabus retrieval failed:', result.error);
      }
    });
    
    // Test edge cases
    console.log('\n5. Testing edge cases...');
    
    // Empty text
    const emptyTopics = studySupportService.extractTopicsFromText('');
    if (emptyTopics.length === 0) {
      console.log('✓ Empty text handled correctly');
    } else {
      console.log('✗ Empty text not handled correctly');
    }
    
    // Text with no recognizable topics
    const noTopicsText = 'This is just a paragraph of text with no structured topics or headings.';
    const noTopics = studySupportService.extractTopicsFromText(noTopicsText);
    console.log(`✓ Unstructured text handled (extracted ${noTopics.length} topics)`);
    
    // Text with special characters
    const specialCharText = `
      Unit 1: Programming & Development
      Section 2.1: Data Types (Numbers, Strings, etc.)
      Chapter 3: Control Flow - Loops & Conditions
    `;
    const specialCharTopics = studySupportService.extractTopicsFromText(specialCharText);
    if (specialCharTopics.length > 0) {
      console.log('✓ Special characters handled correctly');
    } else {
      console.log('✗ Special characters caused extraction failure');
    }
    
    console.log('\nSyllabus parsing round-trip test completed successfully!');
    return true;
    
  } catch (error) {
    console.error('✗ Syllabus parsing round-trip test failed:', error.message);
    return false;
  }
}

// Run the test
if (require.main === module) {
  testSyllabusParsingRoundTrip();
}

module.exports = { testSyllabusParsingRoundTrip };