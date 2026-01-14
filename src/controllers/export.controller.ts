import { Response } from 'express';
import PDFDocument from 'pdfkit';
import { ChartJSNodeCanvas } from 'chartjs-node-canvas';
import path from 'path';
import fs from 'fs';
import { supabase } from '../config/supabase.config';
import { AuthRequest } from '../types/auth.types';
import { ApiResponse } from '../utils/apiResponse.util';
import { logger } from '../utils/logger.util';

// Marathi translations
const MARATHI_TEXT = {
  attendanceReport: 'उपस्थिती अहवाल',
  generated: 'तयार केले',
  employeeDetails: 'कर्मचारी तपशील',
  name: 'नाव',
  email: 'ईमेल',
  phone: 'फोन',
  location: 'स्थान',
  vibhag: 'विभाग',
  period: 'कालावधी',
  leader: 'अध्यक्ष',
  leaderPhone: 'अध्यक्ष फोन',
  summaryAnalytics: 'सारांश आणि विश्लेषण',
  totalDays: 'एकूण दिवस',
  present: 'उपस्थित',
  late: 'उशीर',
  absent: 'अनुपस्थित',
  avgHoursDay: 'सरासरी तास/दिवस',
  totalHours: 'एकूण तास',
  attendanceRecords: 'उपस्थिती नोंदी',
  date: 'तारीख',
  punchIn: 'प्रवेश वेळ',
  punchOut: 'बाहेर पडण्याची वेळ',
  hours: 'तास',
  status: 'स्थिती',
  notes: 'टिप्पण्या',
  footer: 'हा प्रणाली-निर्मित अहवाल आहे. प्रश्नांसाठी, आपल्या टीम लीडरशी संपर्क साधा.',
  page: 'पृष्ठ',
  of: 'च्या',
  onTime: 'वेळेवर',
  earlyDeparture: 'लवकर निघणे',
  overtime: 'ओव्हरटाइम',
  manualEntry: 'मॅन्युअल नोंद',
};

export class AttendanceExportController {
  /**
   * Export attendance report in PDF format
   */
  static async exportAttendanceReport(req: AuthRequest, res: Response): Promise<void> {
    try {
      const userId = req.user?.userId;
      if (!userId) {
        ApiResponse.error(res, 'User not authenticated', 401);
        return;
      }

      const {
        user_id: targetUserId,
        vibhag_id: vibhagId,
        start_date: startDate,
        end_date: endDate,
      } = req.query;

      if (!startDate || !endDate) {
        ApiResponse.error(res, 'Start date and end date are required', 400);
        return;
      }

      // Get attendance records
      let query = supabase
        .from('attendance_records')
        .select(
          `
          id,
          user_id,
          attendance_date,
          punch_in_time,
          punch_out_time,
          working_minutes,
          overtime_minutes,
          status,
          notes,
          is_manual_entry,
          manual_entry_reason,
          users!ar_user_fkey(
            id,
            full_name,
            email,
            phone,
            vibhag_id
          ),
          work_locations(
            location_name,
            city,
            state
          )
        `
        )
        .gte('attendance_date', startDate as string)
        .lte('attendance_date', endDate as string)
        .order('attendance_date', { ascending: false });

      if (targetUserId) {
        query = query.eq('user_id', targetUserId as string);
      }

      if (vibhagId && !targetUserId) {
        const { data: vibhagUsers, error: userError } = await supabase
          .from('users')
          .select('id')
          .eq('vibhag_id', vibhagId as string);

        if (userError) {
          logger.error('Error fetching users for vibhag', { error: userError.message });
          ApiResponse.error(res, 'Failed to fetch users for vibhag', 500);
          return;
        }

        const userIds = vibhagUsers?.map((u) => u.id) || [];

        if (userIds.length === 0) {
          ApiResponse.error(res, 'No users found in the selected vibhag', 404);
          return;
        }

        query = query.in('user_id', userIds);
      }

      const { data: records, error } = await query;

      if (error) {
        logger.error('Error fetching attendance records for export', {
          error: error.message,
          details: error,
        });
        ApiResponse.error(res, `Failed to fetch attendance records: ${error.message}`, 500);
        return;
      }

      if (!records || records.length === 0) {
        ApiResponse.error(res, 'No attendance records found for the selected criteria', 404);
        return;
      }

      // Get vibhag and leader info
      const firstRecord = records[0];
      const user = Array.isArray(firstRecord.users) ? firstRecord.users[0] : firstRecord.users;
      const vibhagIdFromUser = user?.vibhag_id;

      let vibhagData = null;
      let leaderData = null;

      if (vibhagIdFromUser) {
        const { data: vibhag } = await supabase
          .from('vibhags')
          .select('id, vibhag_name, leader_id')
          .eq('id', vibhagIdFromUser)
          .single();

        vibhagData = vibhag;

        if (vibhag?.leader_id) {
          const { data: leader } = await supabase
            .from('users')
            .select('id, full_name, phone')
            .eq('id', vibhag.leader_id)
            .single();

          leaderData = leader;
        }
      }

      // Transform records
      const transformedRecords = records.map((record: any) => ({
        ...record,
        user: Array.isArray(record.users) ? record.users[0] : record.users,
        location: Array.isArray(record.work_locations)
          ? record.work_locations[0]
          : record.work_locations,
        vibhag: vibhagData,
        leader: leaderData,
      }));

      const memberName = transformedRecords[0]?.user?.full_name || 'Member';
      const memberPhone = transformedRecords[0]?.user?.phone || '';
      const memberUserId = transformedRecords[0]?.user?.id || '';

      await AttendanceExportController.generatePDF(
        req,
        res,
        transformedRecords,
        memberName,
        memberPhone,
        memberUserId
      );
    } catch (error: any) {
      logger.error('Error exporting attendance report', { error: error.message });

      if (!res.headersSent) {
        ApiResponse.error(res, `Failed to export attendance report: ${error.message}`, 500);
      }
    }
  }

  /**
   * Generate professional PDF with Marathi support
   */
  private static async generatePDF(
    req: AuthRequest,
    res: Response,
    records: any[],
    memberName: string,
    memberPhone: string,
    memberUserId: string
  ): Promise<void> {
    try {
      const doc = new PDFDocument({
        margin: 30,
        size: 'A4',
        bufferPages: true,
        autoFirstPage: false,
      });

      // Register Devanagari font
      const fontPath = path.join(__dirname, '../fonts/NotoSansDevanagari-Regular.ttf');

      if (fs.existsSync(fontPath)) {
        doc.registerFont('Devanagari', fontPath);
      } else {
        logger.warn('Devanagari font not found at: ' + fontPath);
      }

      // Create safe filename
      const hasMarathi = /[\u0900-\u097F]/.test(memberName);
      const dateStr = new Date().toISOString().split('T')[0];

      let fileName: string;
      if (hasMarathi) {
        const userIdShort = memberUserId.slice(-8);
        fileName = `Attendance_${userIdShort}_${dateStr}.pdf`;
      } else {
        const cleanName = memberName
          .replace(/[^a-zA-Z0-9\s]/g, '')
          .replace(/\s+/g, '_')
          .substring(0, 30);
        fileName = `${cleanName}_Attendance_${dateStr}.pdf`;
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

      doc.pipe(res);

      // PAGE 1: Header and Employee Info
      doc.addPage();

      const firstRecord = records[0];
      const statusChart = await AttendanceExportController.generateStatusChart(records);
      const hoursChart = await AttendanceExportController.generateHoursChart(records);

      // Header
      doc.rect(0, 0, doc.page.width, 100).fill('#4F46E5');

      doc
        .fontSize(24)
        .fillColor('#FFFFFF')
        .font('Devanagari')
        .text(MARATHI_TEXT.attendanceReport, 30, 25, { align: 'center' });

      doc
        .fontSize(10)
        .fillColor('#E0E7FF')
        .font('Devanagari')
        .text(
          `${MARATHI_TEXT.generated}: ${new Date().toLocaleDateString('en-IN', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            timeZone: 'Asia/Kolkata',
          })}`,
          30,
          60,
          { align: 'center' }
        );

      // Employee Information
      let yPos = 120;
      doc.fillColor('#1F2937').fontSize(14).font('Devanagari');
      doc.text(MARATHI_TEXT.employeeDetails, 30, yPos);

      yPos += 20;
      const infoBoxHeight = 95;
      doc
        .roundedRect(30, yPos, doc.page.width - 60, infoBoxHeight, 8)
        .fillAndStroke('#F9FAFB', '#E5E7EB');

      const leftCol = 50;
      const rightCol = 320;
      const lineHeight = 18;
      let infoY = yPos + 15;

      const vibhag = firstRecord?.vibhag;
      const vibhagName = vibhag?.vibhag_name || 'N/A';
      const leader = firstRecord?.leader;
      const leaderName = leader?.full_name || 'N/A';
      const leaderPhone = leader?.phone || 'N/A';

      // Name
      doc.fillColor('#6B7280').fontSize(9).font('Devanagari');
      doc.text(MARATHI_TEXT.name + ':', leftCol, infoY);
      doc.fillColor('#1F2937').fontSize(9).font('Devanagari');
      doc.text(memberName || 'N/A', leftCol + 60, infoY, { width: 180 });

      // Email
      doc.fillColor('#6B7280').fontSize(9).font('Devanagari');
      doc.text(MARATHI_TEXT.email + ':', rightCol, infoY);
      doc.fillColor('#1F2937').font('Helvetica-Bold');
      doc.text(firstRecord?.user?.email || 'N/A', rightCol + 60, infoY, {
        width: 170,
        ellipsis: true,
      });

      infoY += lineHeight;

      // Phone
      doc.fillColor('#6B7280').fontSize(9).font('Devanagari');
      doc.text(MARATHI_TEXT.phone + ':', leftCol, infoY);
      doc.fillColor('#1F2937').font('Helvetica-Bold');
      doc.text(memberPhone || 'N/A', leftCol + 60, infoY);

      // Location
      doc.fillColor('#6B7280').font('Devanagari');
      doc.text(MARATHI_TEXT.location + ':', rightCol, infoY);
      doc.fillColor('#1F2937').font('Devanagari');
      doc.text(firstRecord?.location?.location_name || 'N/A', rightCol + 60, infoY, {
        width: 170,
        ellipsis: true,
      });

      infoY += lineHeight;

      // Vibhag
      doc.fillColor('#6B7280').fontSize(9).font('Devanagari');
      doc.text(MARATHI_TEXT.vibhag + ':', leftCol, infoY);
      doc.fillColor('#1F2937').fontSize(9).font('Devanagari');
      doc.text(vibhagName, leftCol + 60, infoY, { width: 180 });

      // Period
      const startDate = new Date(records[records.length - 1].attendance_date).toLocaleDateString(
        'en-IN',
        { day: '2-digit', month: 'short', year: 'numeric' }
      );
      const endDate = new Date(records[0].attendance_date).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });

      doc.fillColor('#6B7280').font('Devanagari');
      doc.text(MARATHI_TEXT.period + ':', rightCol, infoY);
      doc.fillColor('#1F2937').font('Helvetica-Bold');
      doc.text(`${startDate} - ${endDate}`, rightCol + 60, infoY, { width: 170 });

      infoY += lineHeight;

      // Leader
      doc.fillColor('#6B7280').fontSize(9).font('Devanagari');
      doc.text(MARATHI_TEXT.leader + ':', leftCol, infoY);
      doc.fillColor('#1F2937').fontSize(9).font('Devanagari');
      doc.text(leaderName, leftCol + 60, infoY, { width: 180 });

      // Leader Phone
      doc.fillColor('#6B7280').fontSize(9).font('Devanagari');
      doc.text(MARATHI_TEXT.leaderPhone + ':', rightCol, infoY);
      doc.fillColor('#1F2937').font('Helvetica-Bold');
      doc.text(leaderPhone, rightCol + 80, infoY);

      // Summary
      yPos += infoBoxHeight + 25;
      doc.fillColor('#1F2937').fontSize(14).font('Devanagari');
      doc.text(MARATHI_TEXT.summaryAnalytics, 30, yPos);

      yPos += 20;

      // Statistics
      const totalRecords = records.length;
      const presentCount = records.filter(
        (r) => r.status === 'present' || r.status === 'on_time'
      ).length;
      const absentCount = records.filter((r) => r.status === 'absent').length;
      const lateCount = records.filter((r) => r.status === 'late').length;
      const totalHours = records.reduce((sum, r) => sum + (r.working_minutes || 0), 0) / 60;
      const avgHours = totalHours / totalRecords;

      // Charts
      if (statusChart) {
        doc.image(statusChart, 30, yPos, { width: 250, height: 180 });
      }

      if (hoursChart) {
        doc.image(hoursChart, 300, yPos, { width: 280, height: 180 });
      }

      yPos += 200;

      // Stats Boxes
      const statBoxes = [
        { label: MARATHI_TEXT.totalDays, value: totalRecords, color: '#6366F1' },
        { label: MARATHI_TEXT.present, value: presentCount, color: '#10B981' },
        { label: MARATHI_TEXT.late, value: lateCount, color: '#F59E0B' },
        { label: MARATHI_TEXT.absent, value: absentCount, color: '#EF4444' },
        { label: MARATHI_TEXT.avgHoursDay, value: avgHours.toFixed(1), color: '#8B5CF6' },
        { label: MARATHI_TEXT.totalHours, value: totalHours.toFixed(1), color: '#3B82F6' },
      ];

      const boxWidth = 90;
      const boxHeight = 55;
      const boxGap = 8;

      statBoxes.forEach((stat, index) => {
        const col = index % 3;
        const row = Math.floor(index / 3);
        const x = 30 + col * (boxWidth + boxGap);
        const y = yPos + row * (boxHeight + boxGap);

        doc.roundedRect(x, y, boxWidth, boxHeight, 6).fillAndStroke('#FFFFFF', '#E5E7EB');

        doc.fillColor(stat.color).fontSize(20).font('Helvetica-Bold');
        doc.text(stat.value.toString(), x, y + 10, { width: boxWidth, align: 'center' });

        doc.fillColor('#6B7280').fontSize(7.5).font('Devanagari');
        doc.text(stat.label, x, y + 36, { width: boxWidth, align: 'center' });
      });

      // PAGE 2+: Attendance Records Table
      doc.addPage();
      yPos = 50;

      doc.fillColor('#1F2937').fontSize(14).font('Devanagari');
      doc.text(MARATHI_TEXT.attendanceRecords, 30, yPos);

      yPos += 20;
      const rowHeight = 24;

      // Header
      doc.rect(30, yPos, doc.page.width - 60, 22).fill('#F3F4F6');

      doc.fontSize(8).fillColor('#374151').font('Devanagari');
      const colPositions = {
        date: 40,
        punchIn: 100,
        punchOut: 165,
        hours: 230,
        status: 280,
        notes: 400,
      };

      doc.text(MARATHI_TEXT.date, colPositions.date, yPos + 6);
      doc.text(MARATHI_TEXT.punchIn, colPositions.punchIn, yPos + 6);
      doc.text(MARATHI_TEXT.punchOut, colPositions.punchOut, yPos + 6);
      doc.text(MARATHI_TEXT.hours, colPositions.hours, yPos + 6);
      doc.text(MARATHI_TEXT.status, colPositions.status, yPos + 6);
      doc.text(MARATHI_TEXT.notes, colPositions.notes, yPos + 6);

      yPos += 22;

      // Rows
      records.forEach((record, index) => {
        if (yPos > 750) {
          doc.addPage();
          yPos = 50;

          doc.rect(30, yPos, doc.page.width - 60, 22).fill('#F3F4F6');
          doc.fontSize(8).fillColor('#374151').font('Devanagari');
          doc.text(MARATHI_TEXT.date, colPositions.date, yPos + 6);
          doc.text(MARATHI_TEXT.punchIn, colPositions.punchIn, yPos + 6);
          doc.text(MARATHI_TEXT.punchOut, colPositions.punchOut, yPos + 6);
          doc.text(MARATHI_TEXT.hours, colPositions.hours, yPos + 6);
          doc.text(MARATHI_TEXT.status, colPositions.status, yPos + 6);
          doc.text(MARATHI_TEXT.notes, colPositions.notes, yPos + 6);
          yPos += 22;
        }

        if (index % 2 === 0) {
          doc.rect(30, yPos, doc.page.width - 60, rowHeight).fill('#FAFAFA');
        }

        const date = new Date(record.attendance_date).toLocaleDateString('en-IN', {
          day: '2-digit',
          month: 'short',
        });
        const punchIn = record.punch_in_time
          ? new Date(record.punch_in_time).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
              timeZone: 'Asia/Kolkata',
            })
          : '-';
        const punchOut = record.punch_out_time
          ? new Date(record.punch_out_time).toLocaleTimeString('en-IN', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
              timeZone: 'Asia/Kolkata',
            })
          : '-';
        const hours = record.working_minutes ? (record.working_minutes / 60).toFixed(1) : '0.0';

        let statusText = record.status || 'N/A';
        let statusMarathi = statusText.toUpperCase();
        if (statusText === 'on_time' || statusText === 'present') {
          statusMarathi = MARATHI_TEXT.onTime;
        } else if (statusText === 'late') {
          statusMarathi = MARATHI_TEXT.late;
        } else if (statusText === 'absent') {
          statusMarathi = MARATHI_TEXT.absent;
        } else if (statusText === 'early_departure') {
          statusMarathi = MARATHI_TEXT.earlyDeparture;
        } else if (statusText === 'overtime') {
          statusMarathi = MARATHI_TEXT.overtime;
        }

        let statusColor = '#6B7280';
        if (statusText === 'present' || statusText === 'on_time') statusColor = '#10B981';
        else if (statusText === 'absent') statusColor = '#EF4444';
        else if (statusText === 'late') statusColor = '#F59E0B';
        else if (statusText === 'overtime') statusColor = '#3B82F6';
        else if (statusText === 'early_departure') statusColor = '#8B5CF6';

        doc.fillColor('#374151').fontSize(7.5).font('Helvetica');
        doc.text(date, colPositions.date, yPos + 8);
        doc.text(punchIn, colPositions.punchIn, yPos + 8);
        doc.text(punchOut, colPositions.punchOut, yPos + 8);
        doc.text(hours, colPositions.hours, yPos + 8);

        doc.fillColor(statusColor).font('Devanagari').fontSize(7);
        doc.text(statusMarathi, colPositions.status, yPos + 8, { width: 110 });

        const notes = record.is_manual_entry ? MARATHI_TEXT.manualEntry : record.notes || '-';
        doc.fillColor('#6B7280').fontSize(7).font('Devanagari');
        doc.text(notes, colPositions.notes, yPos + 8, { width: 155, ellipsis: true });

        yPos += rowHeight;
      });

      // Footer on all pages
      const range = doc.bufferedPageRange();
      for (let i = 0; i < range.count; i++) {
        doc.switchToPage(i);
        doc
          .fontSize(8)
          .fillColor('#9CA3AF')
          .font('Devanagari')
          .text(MARATHI_TEXT.footer, 30, doc.page.height - 35, {
            align: 'center',
            width: doc.page.width - 60,
          });

        doc
          .fontSize(7)
          .fillColor('#D1D5DB')
          .font('Devanagari')
          .text(
            `${MARATHI_TEXT.page} ${i + 1} ${MARATHI_TEXT.of} ${range.count}`,
            30,
            doc.page.height - 20,
            {
              align: 'right',
              width: doc.page.width - 60,
            }
          );
      }

      doc.end();
    } catch (error: any) {
      logger.error('Error generating PDF', { error: error.message, stack: error.stack });

      if (!res.headersSent) {
        ApiResponse.error(res, 'Failed to generate PDF report', 500);
      }
    }
  }

  /**
   * Generate status chart with English labels
   */
  private static async generateStatusChart(records: any[]): Promise<Buffer> {
    const width = 400;
    const height = 300;
    const chartJSNodeCanvas = new ChartJSNodeCanvas({ 
      width, 
      height,
      backgroundColour: 'white',
    });

    const presentCount = records.filter(
      (r) => r.status === 'present' || r.status === 'on_time'
    ).length;
    const absentCount = records.filter((r) => r.status === 'absent').length;
    const lateCount = records.filter((r) => r.status === 'late').length;
    const earlyDepartureCount = records.filter((r) => r.status === 'early_departure').length;

    const configuration = {
      type: 'doughnut' as const,
      data: {
        labels: ['Present', 'Late', 'Early Departure', 'Absent'],
        datasets: [
          {
            data: [presentCount, lateCount, earlyDepartureCount, absentCount],
            backgroundColor: ['#10B981', '#F59E0B', '#8B5CF6', '#EF4444'],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        plugins: {
          legend: {
            position: 'bottom' as const,
            labels: {
              font: { size: 11, family: 'Arial' },
              padding: 10,
              color: '#000',
            },
          },
          title: {
            display: true,
            text: 'Attendance Status Distribution',
            font: { size: 14, weight: 'bold' as const, family: 'Arial' },
            padding: { top: 10, bottom: 20 },
            color: '#000',
          },
        },
      },
    };

    return await chartJSNodeCanvas.renderToBuffer(configuration);
  }

  /**
   * Generate hours chart with English labels
   */
  private static async generateHoursChart(records: any[]): Promise<Buffer> {
    const width = 450;
    const height = 300;
    const chartJSNodeCanvas = new ChartJSNodeCanvas({ 
      width, 
      height,
      backgroundColour: 'white',
    });

    const last10Records = records.slice(0, 10).reverse();

    const labels = last10Records.map((r) =>
      new Date(r.attendance_date).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
      })
    );

    const hoursData = last10Records.map((r) =>
      r.working_minutes ? parseFloat((r.working_minutes / 60).toFixed(1)) : 0
    );

    const configuration = {
      type: 'bar' as const,
      data: {
        labels,
        datasets: [
          {
            label: 'Working Hours',
            data: hoursData,
            backgroundColor: '#4F46E5',
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        plugins: {
          legend: {
            display: false,
          },
          title: {
            display: true,
            text: 'Daily Working Hours (Last 10 Days)',
            font: { size: 14, weight: 'bold' as const, family: 'Arial' },
            padding: { top: 10, bottom: 20 },
            color: '#000',
          },
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 12,
            ticks: {
              color: '#000',
              font: { family: 'Arial' },
              callback: function (value: any) {
                return value + 'h';
              },
            },
          },
          x: {
            ticks: {
              color: '#000',
              font: { family: 'Arial' },
            },
          },
        },
      },
    };

    return await chartJSNodeCanvas.renderToBuffer(configuration);
  }
}