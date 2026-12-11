import { db } from './firebase';
import { 
  collection, 
  query, 
  where, 
  getDocs, 
  updateDoc, 
  doc, 
  setDoc, 
  serverTimestamp 
} from 'firebase/firestore';

export async function autoCloseExpiredSessions() {
  try {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
    const currentDate = String(now.getDate()).padStart(2, '0');
    const todayStr = `${currentYear}-${currentMonth}-${currentDate}`;
    
    const currentHour = now.getHours();
    const currentMin = now.getMinutes();
    const currentTotalMin = currentHour * 60 + currentMin;

    // Get all sessions that are still "SEDANG BERLANGSUNG"
    const sessionQuery = query(
      collection(db, 'class_sessions'),
      where('status', '==', 'SEDANG BERLANGSUNG')
    );
    const sessionSnap = await getDocs(sessionQuery);

    if (sessionSnap.empty) return;

    for (const sessionDoc of sessionSnap.docs) {
      const sessionData = sessionDoc.data();
      const sessionDate = sessionData.date;
      const classId = sessionData.classId;

      // Determine session session type (SORE / MALAM)
      // Sore: KELAS A, KELAS B, KELAS C -> past 17:30
      // Malam: KELAS D, KELAS E -> past 20:00
      let maxTotalMin = 0;
      if (['KELAS A', 'KELAS B', 'KELAS C'].includes(classId)) {
        maxTotalMin = 17 * 60 + 30; // 17:30 -> 1050 mins
      } else if (['KELAS D', 'KELAS E'].includes(classId)) {
        maxTotalMin = 20 * 60; // 20:00 -> 1200 mins
      } else {
        maxTotalMin = 22 * 60; // Default fallback to 22:00
      }

      const isPreviousDate = sessionDate < todayStr;
      const isTodayAndPast = sessionDate === todayStr && currentTotalMin > maxTotalMin;

      if (isPreviousDate || isTodayAndPast) {
        console.log(`Auto-closing expired session for class ${classId} on date ${sessionDate}`);
        const sessionId = sessionDoc.id;

        // 1. Fetch all students in this class
        const studentsQuery = query(
          collection(db, 'students'),
          where('className', '==', classId),
          where('isActive', '==', true)
        );
        const studentsSnap = await getDocs(studentsQuery);

        // 2. Fetch all existing attendance records for this session
        const attendanceQuery = query(
          collection(db, 'attendance'),
          where('sessionId', '==', sessionId)
        );
        const attendanceSnap = await getDocs(attendanceQuery);
        const existingStudentIds = attendanceSnap.docs.map(d => d.data().studentId);

        // 3. Mark absent students as ALFA
        const timeString = `${String(currentHour).padStart(2,'0')}:${String(currentMin).padStart(2,'0')}`;
        const promises: Promise<any>[] = [];

        studentsSnap.forEach(s => {
          if (!existingStudentIds.includes(s.id)) {
            const docId = `${sessionId}_${s.id}`;
            promises.push(
              setDoc(doc(db, 'attendance', docId), {
                sessionId,
                studentId: s.id,
                studentName: s.data().name,
                classId,
                date: sessionDate,
                time: timeString,
                status: 'A',
                method: 'MANUAL',
                notes: 'Auto-Alfa (Sistem menutup kelas otomatis karena jam jadwal berakhir)',
                createdAt: serverTimestamp()
              })
            );
          }
        });

        // 4. Update class session to SELESAI
        promises.push(
          updateDoc(doc(db, 'class_sessions', sessionId), {
            status: 'SELESAI',
            closedAt: serverTimestamp(),
            autoClosed: true
          })
        );

        // 5. Add audit log
        const logId = `log_${Date.now()}_${classId}`;
        promises.push(
          setDoc(doc(db, 'audit_logs', logId), {
            action: 'AUTO_CLOSE_SESSION',
            user: 'Sistem',
            details: `Menutup otomatis sesi kelas ${classId} tanggal ${sessionDate} karena melewati batas jam jadwal`,
            timestamp: new Date().toISOString()
          })
        );

        await Promise.all(promises);
      }
    }
  } catch (err) {
    console.error("Error in autoCloseExpiredSessions helper:", err);
  }
}
