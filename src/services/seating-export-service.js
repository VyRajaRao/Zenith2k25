const PDFDocument = require('pdfkit');
const createCsvWriter = require('csv-writer').createObjectCsvWriter;
const fs = require('fs');
const path = require('path');

/**
 * Seating Export Service
 * 
 * Handles export of seating plans to PDF and CSV formats with complete
 * seating record inclusion and professional formatting.
 */

class SeatingExportService {
  constructor() {
    this.exportDir = path.join(process.cwd(), 'exports');
    this.ensureExportDirectory();
  }

  /**
   * Ensure export directory exists
   */
  ensureExportDirectory() {
    if (!fs.existsSync(this.exportDir)) {
      fs.mkdirSync(this.exportDir, { recursive: true });
    }
  }

  /**
   * Export seating plan to PDF
   * @param {Object} seatingPlan - Seating plan with assignments
   * @returns {Object} Export result with file path
   */
  async exportToPDF(seatingPlan) {
    try {
      const fileName = `seating-plan-${seatingPlan.id}-${Date.now()}.pdf`;
      const filePath = path.join(this.exportDir, fileName);

      return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ margin: 50 });
        const stream = fs.createWriteStream(filePath);
        
        doc.pipe(stream);

        // Header
        doc.fontSize(20).text('SEATING PLAN', { align: 'center' });
        doc.moveDown();

        // Exam Information
        doc.fontSize(14).text(`Exam: ${seatingPlan.exam_title}`, { align: 'left' });
        doc.text(`Course: ${seatingPlan.course_code} - ${seatingPlan.course_name}`);
        doc.text(`Date: ${new Date(seatingPlan.exam_date).toLocaleDateString()}`);
        doc.text(`Time: ${seatingPlan.start_time}`);
        doc.text(`Room: ${seatingPlan.room_name} (${seatingPlan.building})`);
        doc.text(`Capacity: ${seatingPlan.capacity} seats`);
        doc.moveDown();

        // Seating Chart Header
        doc.fontSize(16).text('SEATING ARRANGEMENT', { align: 'center' });
        doc.moveDown();

        // Group assignments by row for better visualization
        const assignmentsByRow = {};
        seatingPlan.assignments.forEach(assignment => {
          if (!assignmentsByRow[assignment.row_number]) {
            assignmentsByRow[assignment.row_number] = [];
          }
          assignmentsByRow[assignment.row_number].push(assignment);
        });

        // Draw seating chart
        const startY = doc.y;
        const rowHeight = 40;
        const seatWidth = 80;
        const startX = 50;

        Object.keys(assignmentsByRow).sort((a, b) => parseInt(a) - parseInt(b)).forEach((rowNum, rowIndex) => {
          const row = assignmentsByRow[rowNum];
          const y = startY + (rowIndex * rowHeight);

          // Row label
          doc.fontSize(12).text(`Row ${rowNum}:`, startX, y);

          // Sort seats in row by bench and seat number
          row.sort((a, b) => a.seat_number.localeCompare(b.seat_number));

          row.forEach((assignment, seatIndex) => {
            const x = startX + 60 + (seatIndex * seatWidth);
            
            // Draw seat box
            doc.rect(x, y - 5, seatWidth - 5, 30).stroke();
            
            // Seat number
            doc.fontSize(8).text(assignment.seat_number, x + 2, y - 2);
            
            // Student name (truncated if too long)
            const studentName = `${assignment.first_name} ${assignment.last_name}`;
            const truncatedName = studentName.length > 12 ? studentName.substring(0, 12) + '...' : studentName;
            doc.fontSize(8).text(truncatedName, x + 2, y + 8);
            
            // Student number
            doc.fontSize(7).text(assignment.student_number, x + 2, y + 18);
          });
        });

        // Student List
        doc.addPage();
        doc.fontSize(16).text('STUDENT LIST', { align: 'center' });
        doc.moveDown();

        // Table headers
        const tableStartY = doc.y;
        doc.fontSize(10);
        doc.text('S.No', 50, tableStartY);
        doc.text('Student Number', 100, tableStartY);
        doc.text('Student Name', 200, tableStartY);
        doc.text('Department', 350, tableStartY);
        doc.text('Seat', 450, tableStartY);
        doc.text('Bench', 500, tableStartY);

        // Draw header line
        doc.moveTo(50, tableStartY + 15).lineTo(550, tableStartY + 15).stroke();

        // Student data
        let currentY = tableStartY + 25;
        seatingPlan.assignments.forEach((assignment, index) => {
          if (currentY > 750) { // New page if needed
            doc.addPage();
            currentY = 50;
          }

          doc.text((index + 1).toString(), 50, currentY);
          doc.text(assignment.student_number, 100, currentY);
          doc.text(`${assignment.first_name} ${assignment.last_name}`, 200, currentY);
          doc.text(assignment.department, 350, currentY);
          doc.text(assignment.seat_number, 450, currentY);
          doc.text(assignment.bench_number, 500, currentY);
          
          currentY += 20;
        });

        // Footer
        doc.fontSize(8).text(
          `Generated on: ${new Date().toLocaleString()}`,
          50,
          doc.page.height - 50,
          { align: 'center' }
        );

        doc.end();

        stream.on('finish', () => {
          resolve({
            success: true,
            filePath,
            fileName,
            fileSize: fs.statSync(filePath).size
          });
        });

        stream.on('error', (error) => {
          reject({
            success: false,
            error: error.message
          });
        });
      });

    } catch (error) {
      console.error('Export to PDF error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Export seating plan to CSV
   * @param {Object} seatingPlan - Seating plan with assignments
   * @returns {Object} Export result with file path
   */
  async exportToCSV(seatingPlan) {
    try {
      const fileName = `seating-plan-${seatingPlan.id}-${Date.now()}.csv`;
      const filePath = path.join(this.exportDir, fileName);

      // Prepare CSV data
      const csvData = seatingPlan.assignments.map((assignment, index) => ({
        serial_number: index + 1,
        student_number: assignment.student_number,
        first_name: assignment.first_name,
        last_name: assignment.last_name,
        full_name: `${assignment.first_name} ${assignment.last_name}`,
        department: assignment.department,
        seat_number: assignment.seat_number,
        bench_number: assignment.bench_number,
        row_number: assignment.row_number,
        room_name: seatingPlan.room_name,
        building: seatingPlan.building,
        exam_title: seatingPlan.exam_title,
        course_code: seatingPlan.course_code,
        course_name: seatingPlan.course_name,
        exam_date: seatingPlan.exam_date,
        start_time: seatingPlan.start_time
      }));

      // Create CSV writer
      const csvWriter = createCsvWriter({
        path: filePath,
        header: [
          { id: 'serial_number', title: 'S.No' },
          { id: 'student_number', title: 'Student Number' },
          { id: 'first_name', title: 'First Name' },
          { id: 'last_name', title: 'Last Name' },
          { id: 'full_name', title: 'Full Name' },
          { id: 'department', title: 'Department' },
          { id: 'seat_number', title: 'Seat Number' },
          { id: 'bench_number', title: 'Bench Number' },
          { id: 'row_number', title: 'Row Number' },
          { id: 'room_name', title: 'Room Name' },
          { id: 'building', title: 'Building' },
          { id: 'exam_title', title: 'Exam Title' },
          { id: 'course_code', title: 'Course Code' },
          { id: 'course_name', title: 'Course Name' },
          { id: 'exam_date', title: 'Exam Date' },
          { id: 'start_time', title: 'Start Time' }
        ]
      });

      await csvWriter.writeRecords(csvData);

      return {
        success: true,
        filePath,
        fileName,
        fileSize: fs.statSync(filePath).size,
        recordCount: csvData.length
      };

    } catch (error) {
      console.error('Export to CSV error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Export multiple seating plans (for multi-room exams)
   * @param {Array} seatingPlans - Array of seating plans
   * @param {string} format - Export format ('pdf' or 'csv')
   * @returns {Object} Export result with file paths
   */
  async exportMultiplePlans(seatingPlans, format = 'pdf') {
    try {
      const results = [];

      for (const plan of seatingPlans) {
        let result;
        if (format.toLowerCase() === 'pdf') {
          result = await this.exportToPDF(plan);
        } else if (format.toLowerCase() === 'csv') {
          result = await this.exportToCSV(plan);
        } else {
          throw new Error('Invalid format. Supported formats: pdf, csv');
        }

        if (result.success) {
          results.push({
            planId: plan.id,
            roomName: plan.room_name,
            fileName: result.fileName,
            filePath: result.filePath,
            fileSize: result.fileSize
          });
        } else {
          console.error(`Failed to export plan ${plan.id}:`, result.error);
        }
      }

      return {
        success: true,
        exports: results,
        totalFiles: results.length
      };

    } catch (error) {
      console.error('Export multiple plans error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Export consolidated seating plan (all rooms in one file)
   * @param {Array} seatingPlans - Array of seating plans
   * @param {Object} examInfo - Exam information
   * @param {string} format - Export format ('pdf' or 'csv')
   * @returns {Object} Export result with file path
   */
  async exportConsolidated(seatingPlans, examInfo, format = 'pdf') {
    try {
      if (format.toLowerCase() === 'pdf') {
        return await this.exportConsolidatedPDF(seatingPlans, examInfo);
      } else if (format.toLowerCase() === 'csv') {
        return await this.exportConsolidatedCSV(seatingPlans, examInfo);
      } else {
        throw new Error('Invalid format. Supported formats: pdf, csv');
      }
    } catch (error) {
      console.error('Export consolidated error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  /**
   * Export consolidated PDF
   * @param {Array} seatingPlans - Array of seating plans
   * @param {Object} examInfo - Exam information
   * @returns {Object} Export result
   */
  async exportConsolidatedPDF(seatingPlans, examInfo) {
    const fileName = `consolidated-seating-${examInfo.exam_id}-${Date.now()}.pdf`;
    const filePath = path.join(this.exportDir, fileName);

    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50 });
      const stream = fs.createWriteStream(filePath);
      
      doc.pipe(stream);

      // Title page
      doc.fontSize(24).text('CONSOLIDATED SEATING PLAN', { align: 'center' });
      doc.moveDown();

      doc.fontSize(16).text(`Exam: ${examInfo.title}`, { align: 'center' });
      doc.text(`Course: ${examInfo.course_code} - ${examInfo.course_name}`, { align: 'center' });
      doc.text(`Date: ${new Date(examInfo.exam_date).toLocaleDateString()}`, { align: 'center' });
      doc.text(`Time: ${examInfo.start_time}`, { align: 'center' });
      doc.moveDown();

      // Summary
      const totalStudents = seatingPlans.reduce((sum, plan) => sum + plan.assignments.length, 0);
      doc.fontSize(14).text(`Total Students: ${totalStudents}`, { align: 'center' });
      doc.text(`Total Rooms: ${seatingPlans.length}`, { align: 'center' });

      // Room-wise breakdown
      seatingPlans.forEach((plan, index) => {
        doc.addPage();
        doc.fontSize(18).text(`Room ${index + 1}: ${plan.room_name}`, { align: 'center' });
        doc.fontSize(12).text(`Building: ${plan.building}`);
        doc.text(`Students: ${plan.assignments.length}`);
        doc.moveDown();

        // Student list for this room
        let currentY = doc.y;
        doc.fontSize(10);
        doc.text('S.No', 50, currentY);
        doc.text('Student Number', 100, currentY);
        doc.text('Student Name', 200, currentY);
        doc.text('Seat', 400, currentY);
        doc.text('Bench', 450, currentY);

        doc.moveTo(50, currentY + 15).lineTo(500, currentY + 15).stroke();
        currentY += 25;

        plan.assignments.forEach((assignment, studentIndex) => {
          if (currentY > 750) {
            doc.addPage();
            currentY = 50;
          }

          doc.text((studentIndex + 1).toString(), 50, currentY);
          doc.text(assignment.student_number, 100, currentY);
          doc.text(`${assignment.first_name} ${assignment.last_name}`, 200, currentY);
          doc.text(assignment.seat_number, 400, currentY);
          doc.text(assignment.bench_number, 450, currentY);
          
          currentY += 20;
        });
      });

      doc.end();

      stream.on('finish', () => {
        resolve({
          success: true,
          filePath,
          fileName,
          fileSize: fs.statSync(filePath).size
        });
      });

      stream.on('error', (error) => {
        reject({
          success: false,
          error: error.message
        });
      });
    });
  }

  /**
   * Export consolidated CSV
   * @param {Array} seatingPlans - Array of seating plans
   * @param {Object} examInfo - Exam information
   * @returns {Object} Export result
   */
  async exportConsolidatedCSV(seatingPlans, examInfo) {
    const fileName = `consolidated-seating-${examInfo.exam_id}-${Date.now()}.csv`;
    const filePath = path.join(this.exportDir, fileName);

    // Combine all assignments
    const allAssignments = [];
    let serialNumber = 1;

    seatingPlans.forEach(plan => {
      plan.assignments.forEach(assignment => {
        allAssignments.push({
          serial_number: serialNumber++,
          student_number: assignment.student_number,
          first_name: assignment.first_name,
          last_name: assignment.last_name,
          full_name: `${assignment.first_name} ${assignment.last_name}`,
          department: assignment.department,
          seat_number: assignment.seat_number,
          bench_number: assignment.bench_number,
          row_number: assignment.row_number,
          room_name: plan.room_name,
          building: plan.building,
          exam_title: examInfo.title,
          course_code: examInfo.course_code,
          course_name: examInfo.course_name,
          exam_date: examInfo.exam_date,
          start_time: examInfo.start_time
        });
      });
    });

    const csvWriter = createCsvWriter({
      path: filePath,
      header: [
        { id: 'serial_number', title: 'S.No' },
        { id: 'student_number', title: 'Student Number' },
        { id: 'first_name', title: 'First Name' },
        { id: 'last_name', title: 'Last Name' },
        { id: 'full_name', title: 'Full Name' },
        { id: 'department', title: 'Department' },
        { id: 'seat_number', title: 'Seat Number' },
        { id: 'bench_number', title: 'Bench Number' },
        { id: 'row_number', title: 'Row Number' },
        { id: 'room_name', title: 'Room Name' },
        { id: 'building', title: 'Building' },
        { id: 'exam_title', title: 'Exam Title' },
        { id: 'course_code', title: 'Course Code' },
        { id: 'course_name', title: 'Course Name' },
        { id: 'exam_date', title: 'Exam Date' },
        { id: 'start_time', title: 'Start Time' }
      ]
    });

    await csvWriter.writeRecords(allAssignments);

    return {
      success: true,
      filePath,
      fileName,
      fileSize: fs.statSync(filePath).size,
      recordCount: allAssignments.length
    };
  }

  /**
   * Clean up old export files
   * @param {number} maxAgeHours - Maximum age in hours
   * @returns {Object} Cleanup result
   */
  async cleanupOldExports(maxAgeHours = 24) {
    try {
      const files = fs.readdirSync(this.exportDir);
      const cutoffTime = Date.now() - (maxAgeHours * 60 * 60 * 1000);
      let deletedCount = 0;

      for (const file of files) {
        const filePath = path.join(this.exportDir, file);
        const stats = fs.statSync(filePath);
        
        if (stats.mtime.getTime() < cutoffTime) {
          fs.unlinkSync(filePath);
          deletedCount++;
        }
      }

      return {
        success: true,
        deletedCount,
        message: `Cleaned up ${deletedCount} old export files`
      };

    } catch (error) {
      console.error('Cleanup old exports error:', error);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = SeatingExportService;