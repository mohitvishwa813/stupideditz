import { turso } from './tursoClient';
import { 
  CourseSession, 
  VideoAsset, 
  YouTubeBreakdown, 
  RegisteredStudent, 
  StudentSubmission, 
  UserProfile,
  Course,
  EnrolledCourseInfo,
  SessionType,
  HeroShowcaseOption,
  RecordedBundle,
  BundlePromo,
  Coupon
} from '../types';
import { INITIAL_SESSIONS, INITIAL_ASSETS, INITIAL_YOUTUBE_BREAKDOWNS, INITIAL_STUDENTS, INITIAL_HERO_OPTIONS } from '../data/initialData';
import { COURSES_CATALOG, DEFAULT_ENROLLED_COURSES } from '../data/coursesData';
import { DEFAULT_ADMIN_USER, DEFAULT_STUDENT_USER } from './storageService';

export class DbService {
  // Ensure Turso database tables exist
  static async initCourseTables() {
    try {
      await turso.execute(`
        CREATE TABLE IF NOT EXISTS courses (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          subtitle TEXT,
          description TEXT,
          batch_name TEXT,
          price REAL NOT NULL,
          original_price REAL,
          rating REAL DEFAULT 4.98,
          level TEXT,
          thumbnail_url TEXT,
          instructor_name TEXT,
          instructor_role TEXT,
          is_popular INTEGER DEFAULT 0,
          is_published INTEGER DEFAULT 1,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
      try {
        await turso.execute(`ALTER TABLE courses ADD COLUMN batch_name TEXT`);
      } catch {
        // Column may already exist
      }

      await turso.execute(`
        CREATE TABLE IF NOT EXISTS course_highlights (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          course_id TEXT NOT NULL,
          highlight_text TEXT NOT NULL,
          display_order INTEGER DEFAULT 1
        )
      `);

      await turso.execute(`
        CREATE TABLE IF NOT EXISTS youtube_breakdowns (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          youtube_id TEXT NOT NULL,
          video_url TEXT NOT NULL,
          thumbnail_url TEXT NOT NULL,
          views_count TEXT,
          duration TEXT,
          description TEXT,
          project_url TEXT,
          assets_used TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      await turso.execute(`
        CREATE TABLE IF NOT EXISTS breakdown_timeline_markers (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          breakdown_id TEXT NOT NULL,
          timestamp TEXT NOT NULL,
          seconds INTEGER NOT NULL,
          label TEXT NOT NULL,
          effect TEXT,
          asset_name TEXT,
          display_order INTEGER DEFAULT 1
        )
      `);

      await turso.execute(`
        CREATE TABLE IF NOT EXISTS bundle_promos (
          id TEXT PRIMARY KEY,
          badge_text TEXT,
          title TEXT NOT NULL,
          description TEXT,
          current_price REAL NOT NULL,
          original_price REAL NOT NULL,
          drive_link TEXT NOT NULL,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      await turso.execute(`
        CREATE TABLE IF NOT EXISTS recorded_bundles (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          subtitle TEXT,
          description TEXT,
          price REAL NOT NULL,
          original_price REAL,
          thumbnail TEXT,
          drive_link TEXT NOT NULL,
          total_hours TEXT,
          total_sessions_count INTEGER DEFAULT 26,
          badge_text TEXT DEFAULT 'FULL RECORDED COLLECTION',
          is_published INTEGER DEFAULT 1,
          updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);

      await turso.execute(`
        CREATE TABLE IF NOT EXISTS recorded_bundle_highlights (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          bundle_id TEXT NOT NULL,
          highlight_text TEXT NOT NULL,
          display_order INTEGER DEFAULT 1
        )
      `);
    } catch (e) {
      console.warn('Turso tables initialization note:', e);
    }
  }

  // Fetch Courses Catalog from Turso
  static async getCourses(): Promise<Course[]> {
    try {
      await this.initCourseTables();
      let coursesRes = await turso.execute('SELECT * FROM courses');

      if (coursesRes.rows.length === 0) {
        return [];
      }

      const highlightsRes = await turso.execute('SELECT * FROM course_highlights ORDER BY display_order ASC');
      const tagsRes = await turso.execute('SELECT * FROM course_tags');

      return coursesRes.rows.map((r: any) => {
        const courseId = String(r.id);
        const highlights = highlightsRes.rows
          .filter((h: any) => String(h.course_id) === courseId)
          .map((h: any) => String(h.highlight_text));
        const tags = tagsRes.rows
          .filter((t: any) => String(t.course_id) === courseId)
          .map((t: any) => String(t.tag_name));

        return {
          id: courseId,
          title: String(r.title),
          subtitle: String(r.subtitle || ''),
          batch: String(r.batch_name || r.batch || 'September 2026 Live Cohort'),
          startDate: '15 Sep 2026',
          totalDays: 26,
          durationWeeks: 6,
          price: Number(r.price),
          originalPrice: Number(r.original_price || r.price * 2),
          rating: Number(r.rating || 4.98),
          reviewsCount: Number(r.reviews_count || 100),
          studentsCount: Number(r.students_count || 500),
          level: String(r.level || 'Beginner to Advanced Pro'),
          tags: tags.length > 0 ? tags : ['DaVinci Resolve 19', 'Live 90-Min Classes'],
          thumbnail: String(r.thumbnail_url),
          description: String(r.description || ''),
          highlights: highlights.length > 0 ? highlights : [
            '26 Days of Interactive Live Classes (Mon–Fri, 3:30 PM IST)',
            'Every Saturday Dedicated Doubt Clearing & Timeline Review'
          ],
          instructorName: String(r.instructor_name || 'Arjun Rajput'),
          instructorRole: String(r.instructor_role || 'Lead Documentary Editor'),
          instructorAvatar: String(r.instructor_avatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80'),
          isPopular: Boolean(r.is_popular),
          isPublished: r.is_published !== undefined && r.is_published !== null ? Boolean(r.is_published) : true,
          whatYouWillLearnLink: r.what_you_will_learn_link ? String(r.what_you_will_learn_link) : undefined
        };
      });
    } catch (err) {
      console.warn('Turso DB getCourses error:', err);
      return COURSES_CATALOG;
    }
  }

  // Create or Update Masterclass Course in Turso Cloud Database
  static async saveCourseToDb(course: Course): Promise<boolean> {
    try {
      await this.initCourseTables();

      // Check if course row exists by exact ID
      const existing = await turso.execute({
        sql: `SELECT id FROM courses WHERE id = ? OR id = CAST(? AS INTEGER)`,
        args: [course.id, isNaN(Number(course.id)) ? -99999 : Number(course.id)]
      });

      if (existing.rows.length > 0) {
        const targetId = existing.rows[0].id;
        await turso.execute({
          sql: `UPDATE courses SET
            title = ?,
            subtitle = ?,
            description = ?,
            batch_name = ?,
            price = ?,
            original_price = ?,
            level = ?,
            thumbnail_url = ?,
            instructor_name = ?,
            instructor_role = ?,
            is_popular = ?,
            is_published = ?,
            what_you_will_learn_link = ?
          WHERE id = ?`,
          args: [
            course.title,
            course.subtitle || '',
            course.description || '',
            course.batch || 'September 2026 Live Cohort',
            course.price,
            course.originalPrice || course.price * 2,
            course.level || 'Beginner to Advanced Pro',
            course.thumbnail,
            course.instructorName || 'Arjun Rajput',
            course.instructorRole || 'Lead Editor',
            course.isPopular ? 1 : 0,
            course.isPublished !== undefined ? (course.isPublished ? 1 : 0) : 1,
            course.whatYouWillLearnLink || null,
            targetId
          ]
        });
      } else {
        await turso.execute({
          sql: `INSERT INTO courses (
            id, title, subtitle, description, batch_name, price, original_price, rating, level, thumbnail_url, instructor_name, instructor_role, is_popular, is_published, what_you_will_learn_link
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            course.id,
            course.title,
            course.subtitle || '',
            course.description || '',
            course.batch || 'September 2026 Live Cohort',
            course.price,
            course.originalPrice || course.price * 2,
            course.rating || 4.98,
            course.level || 'Beginner to Advanced Pro',
            course.thumbnail,
            course.instructorName || 'Arjun Rajput',
            course.instructorRole || 'Lead Editor',
            course.isPopular ? 1 : 0,
            course.isPublished !== undefined ? (course.isPublished ? 1 : 0) : 1,
            course.whatYouWillLearnLink || null
          ]
        });
      }

      // Also sync highlights to course_highlights table if present
      if (course.highlights && course.highlights.length > 0) {
        await turso.execute({
          sql: `DELETE FROM course_highlights WHERE course_id = ? OR course_id = CAST(? AS INTEGER)`,
          args: [course.id, isNaN(Number(course.id)) ? 0 : Number(course.id)]
        });
        for (let i = 0; i < course.highlights.length; i++) {
          await turso.execute({
            sql: `INSERT INTO course_highlights (course_id, highlight_text, display_order) VALUES (?, ?, ?)`,
            args: [course.id, course.highlights[i], i + 1]
          });
        }
      }

      console.log(`⚡ [Turso DB] Successfully updated course "${course.title}" (Price: ₹${course.price}) in Turso Cloud DB!`);
      return true;
    } catch (err) {
      console.warn('Failed saving course to Turso DB:', err);
      return false;
    }
  }

  // Delete Masterclass Course from Turso Cloud Database
  static async deleteCourseFromDb(courseId: string): Promise<boolean> {
    try {
      await turso.execute({
        sql: `DELETE FROM courses WHERE id = ?`,
        args: [courseId]
      });
      return true;
    } catch (err) {
      console.warn('Failed deleting course from Turso DB:', err);
      return false;
    }
  }

  // Toggle Publish / Hide status of a Course
  static async toggleCoursePublish(courseId: string, isPublished: boolean): Promise<boolean> {
    try {
      await this.initCourseTables();
      await turso.execute({
        sql: `UPDATE courses SET is_published = ? WHERE id = ? OR id = CAST(? AS INTEGER)`,
        args: [isPublished ? 1 : 0, courseId, isNaN(Number(courseId)) ? -99999 : Number(courseId)]
      });
      return true;
    } catch (err) {
      console.warn('Failed toggling course publish in Turso DB:', err);
      return false;
    }
  }

  // Fetch Live 26-Day Curriculum Sessions from Turso
  static async getSessions(): Promise<CourseSession[]> {
    try {
      const res = await turso.execute('SELECT * FROM course_sessions ORDER BY date_iso ASC');
      if (res.rows.length === 0) return [];

      return res.rows.map((r: any) => ({
        id: String(r.id),
        dayNumber: r.day_number ? (isNaN(Number(r.day_number)) ? String(r.day_number) : Number(r.day_number)) : '—',
        dayCode: String(r.day_code || 'D1'),
        weekNumber: Number(r.week_number || 1),
        dateFormatted: String(r.date_formatted || ''),
        dateIso: String(r.date_iso || ''),
        dayOfWeek: String(r.date_formatted?.split(' ')[2]?.replace('(', '').replace(')', '').toUpperCase() || 'MON'),
        dayOfMonth: String(r.date_formatted?.split(' ')[0] || '15'),
        monthShort: String(r.date_formatted?.split(' ')[1] || 'SEP'),
        type: String(r.type || 'Live Class') as SessionType,
        topic: String(r.topic),
        agenda: String(r.agenda || ''),
        subtopics: [],
        deckUrl: String(r.deck_url || ''),
        filesDriveUrl: String(r.files_drive_url || ''),
        meetUrl: String(r.meet_url || ''),
        recordingUrl: String(r.recording_url || ''),
        assignmentUrl: String(r.assignment_url || ''),
        batch: String(r.batch_name || 'September 2026') as any,
        status: String(r.status || 'upcoming') as any,
        timeIST: String(r.time_ist || '3:30 PM'),
        durationMinutes: Number(r.duration_minutes || 90)
      }));
    } catch (err) {
      console.warn('Using fallback sessions due to DB query error:', err);
      return [];
    }
  }

  // Fetch YouTube Breakdowns from Turso
  static async getYouTubeBreakdowns(): Promise<YouTubeBreakdown[]> {
    try {
      await this.initCourseTables();
      let breakdownsRes = await turso.execute('SELECT * FROM youtube_breakdowns ORDER BY created_at ASC');
      
      if (breakdownsRes.rows.length === 0) {
        return [];
      }

      const markersRes = await turso.execute('SELECT * FROM breakdown_timeline_markers ORDER BY display_order ASC');

      return breakdownsRes.rows.map((r: any) => {
        const breakdownId = String(r.id);
        const markers = markersRes.rows
          .filter((m: any) => String(m.breakdown_id) === breakdownId)
          .map((m: any) => ({
            timestamp: String(m.timestamp),
            seconds: Number(m.seconds),
            label: String(m.label),
            effect: String(m.effect || ''),
            assetName: m.asset_name ? String(m.asset_name) : undefined
          }));

        return {
          id: breakdownId,
          title: String(r.title),
          youtubeId: String(r.youtube_id),
          videoUrl: String(r.video_url),
          thumbnailUrl: String(r.thumbnail_url),
          views: String(r.views_count || '1M views'),
          duration: String(r.duration || '15:00'),
          description: String(r.description || ''),
          projectUrl: r.project_url ? String(r.project_url) : '',
          assetsUsed: r.assets_used ? JSON.parse(r.assets_used) : [],
          timelineMarkers: markers
        };
      });
    } catch (err) {
      console.warn('Using fallback breakdowns due to DB query error:', err);
      return [];
    }
  }

  static async saveYouTubeBreakdownToDb(breakdown: YouTubeBreakdown, displayOrder: number): Promise<void> {
    try {
      await turso.execute({
        sql: `INSERT INTO youtube_breakdowns 
          (id, title, youtube_id, video_url, thumbnail_url, views_count, duration, description, project_url, assets_used) 
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
          title=excluded.title, youtube_id=excluded.youtube_id, video_url=excluded.video_url, thumbnail_url=excluded.thumbnail_url,
          views_count=excluded.views_count, duration=excluded.duration, description=excluded.description, project_url=excluded.project_url, assets_used=excluded.assets_used`,
        args: [
          breakdown.id, breakdown.title, breakdown.youtubeId, breakdown.videoUrl, breakdown.thumbnailUrl,
          breakdown.views, breakdown.duration, breakdown.description, breakdown.projectUrl || '', JSON.stringify(breakdown.assetsUsed || [])
        ]
      });

      // Delete existing markers for this breakdown
      await turso.execute({
        sql: `DELETE FROM breakdown_timeline_markers WHERE breakdown_id = ?`,
        args: [breakdown.id]
      });

      // Insert new markers
      for (let i = 0; i < breakdown.timelineMarkers.length; i++) {
        const m = breakdown.timelineMarkers[i];
        await turso.execute({
          sql: `INSERT INTO breakdown_timeline_markers 
            (breakdown_id, timestamp, seconds, label, effect, asset_name, display_order) 
            VALUES (?, ?, ?, ?, ?, ?, ?)`,
          args: [
            breakdown.id, m.timestamp, m.seconds, m.label, m.effect, m.assetName || null, i + 1
          ]
        });
      }
    } catch (e) {
      console.error('Error saving youtube breakdown to DB', e);
    }
  }

  static async deleteYouTubeBreakdownFromDb(breakdownId: string): Promise<boolean> {
    try {
      await turso.execute({
        sql: `DELETE FROM breakdown_timeline_markers WHERE breakdown_id = ?`,
        args: [breakdownId]
      });
      await turso.execute({
        sql: `DELETE FROM youtube_breakdowns WHERE id = ?`,
        args: [breakdownId]
      });
      return true;
    } catch (e) {
      console.error('Error deleting youtube breakdown from DB', e);
      return false;
    }
  }

  // Recorded Bundles Collection (Masterclass Recorded Editions)
  static async getRecordedBundles(): Promise<RecordedBundle[]> {
    try {
      await this.initCourseTables();
      const res = await turso.execute('SELECT * FROM recorded_bundles ORDER BY updated_at DESC');
      if (res.rows.length === 0) {
        // Return default starter bundle if none created yet
        return [{
          id: 'bundle-recorded-masterclass-26',
          title: 'DaVinci Resolve: Complete 26-Day Recorded Masterclass Archive',
          subtitle: 'Instant Lifetime Access to all 26 recorded cohort live sessions, raw practice timelines, sound library, and project files.',
          description: 'Cannot attend the live 3:30 PM IST cohort? Get instant access to the complete 26-day recorded collection. Includes all raw .drfx Fusion node files, Fairlight master audio stems, documentary grading timelines, and homework assignments.',
          price: 2499,
          originalPrice: 4999,
          thumbnail: 'https://ik.imagekit.io/icyqvq18nj/ChatGPT%20Image%20Sep%2026,%202026,%2003_23_40%20AM.png?updatedAt=1790373254706',
          driveLink: 'https://drive.google.com/drive/folders/stupideditz-recorded-masterclass-archive',
          totalHours: '40+ Hours',
          totalSessionsCount: 26,
          badgeText: 'INSTANT ACCESS ARCHIVE',
          isPublished: true,
          highlights: [
            'All 26 Daily Class Recordings in 1080p 60FPS (Full Uncut)',
            'Full 40GB+ Sound Packs, Film Grains & 3D LUTs Included',
            'All Raw Practice Footage & DaVinci .dra Project Archives',
            'Lifetime Drive Access with Continuous Timeline Updates',
            'Automatically Added to Your Student Asset Vault on Purchase'
          ]
        }];
      }

      const highlightsRes = await turso.execute('SELECT * FROM recorded_bundle_highlights ORDER BY display_order ASC');

      return res.rows.map((r: any) => {
        const bundleId = String(r.id);
        const highlights = highlightsRes.rows
          .filter((h: any) => String(h.bundle_id) === bundleId)
          .map((h: any) => String(h.highlight_text));

        return {
          id: bundleId,
          title: String(r.title),
          subtitle: String(r.subtitle || ''),
          description: String(r.description || ''),
          price: Number(r.price || 0),
          originalPrice: Number(r.original_price || (r.price ? r.price * 2 : 0)),
          thumbnail: String(r.thumbnail || 'https://ik.imagekit.io/icyqvq18nj/ChatGPT%20Image%20Sep%2026,%202026,%2003_23_40%20AM.png?updatedAt=1790373254706'),
          driveLink: String(r.drive_link || ''),
          totalHours: String(r.total_hours || '40+ Hours'),
          totalSessionsCount: Number(r.total_sessions_count || 26),
          badgeText: String(r.badge_text || 'RECORDED ARCHIVE'),
          isPublished: r.is_published !== undefined && r.is_published !== null ? Boolean(r.is_published) : true,
          highlights: highlights.length > 0 ? highlights : [
            'All 26 Daily Class Recordings in 1080p 60FPS',
            'Includes All 40GB+ Practice Assets & Timelines',
            'Instant Google Drive Access directly in Student Asset Vault'
          ]
        };
      });
    } catch (err) {
      console.warn('Failed to load recorded bundles from DB:', err);
      return [];
    }
  }

  static async saveRecordedBundleToDb(bundle: RecordedBundle): Promise<boolean> {
    try {
      await this.initCourseTables();
      await turso.execute({
        sql: `INSERT INTO recorded_bundles (
          id, title, subtitle, description, price, original_price, thumbnail, drive_link, total_hours, total_sessions_count, badge_text, is_published, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          subtitle = excluded.subtitle,
          description = excluded.description,
          price = excluded.price,
          original_price = excluded.original_price,
          thumbnail = excluded.thumbnail,
          drive_link = excluded.drive_link,
          total_hours = excluded.total_hours,
          total_sessions_count = excluded.total_sessions_count,
          badge_text = excluded.badge_text,
          is_published = excluded.is_published,
          updated_at = CURRENT_TIMESTAMP`,
        args: [
          bundle.id,
          bundle.title,
          bundle.subtitle || '',
          bundle.description || '',
          bundle.price,
          bundle.originalPrice || bundle.price * 2,
          bundle.thumbnail || '',
          bundle.driveLink,
          bundle.totalHours || '40+ Hours',
          bundle.totalSessionsCount || 26,
          bundle.badgeText || 'RECORDED COLLECTION',
          bundle.isPublished !== false ? 1 : 0
        ]
      });

      // Save highlights
      if (bundle.highlights && bundle.highlights.length > 0) {
        await turso.execute({
          sql: 'DELETE FROM recorded_bundle_highlights WHERE bundle_id = ?',
          args: [bundle.id]
        });
        for (let i = 0; i < bundle.highlights.length; i++) {
          await turso.execute({
            sql: 'INSERT INTO recorded_bundle_highlights (bundle_id, highlight_text, display_order) VALUES (?, ?, ?)',
            args: [bundle.id, bundle.highlights[i], i + 1]
          });
        }
      }

      return true;
    } catch (err) {
      console.error('Failed saving recorded bundle to DB:', err);
      return false;
    }
  }

  static async toggleRecordedBundlePublish(bundleId: string, isPublished: boolean): Promise<boolean> {
    try {
      await this.initCourseTables();
      await turso.execute({
        sql: 'UPDATE recorded_bundles SET is_published = ? WHERE id = ?',
        args: [isPublished ? 1 : 0, bundleId]
      });
      return true;
    } catch (err) {
      console.error('Failed toggling recorded bundle publish:', err);
      return false;
    }
  }

  static async deleteRecordedBundleFromDb(bundleId: string): Promise<boolean> {
    try {
      await turso.execute({
        sql: 'DELETE FROM recorded_bundle_highlights WHERE bundle_id = ?',
        args: [bundleId]
      });
      await turso.execute({
        sql: 'DELETE FROM recorded_bundles WHERE id = ?',
        args: [bundleId]
      });
      return true;
    } catch (err) {
      console.error('Failed deleting recorded bundle from DB:', err);
      return false;
    }
  }

  // Bundle Promo
  static async getBundlePromo(): Promise<BundlePromo> {
    try {
      await this.initCourseTables();
      const res = await turso.execute("SELECT * FROM bundle_promos WHERE id = 'main_promo'");
      if (res.rows.length === 0) {
        return null as any; // No bundle promo found
      }
      
      const r = res.rows[0] as any;
      return {
        id: String(r.id || 'main_promo'),
        badgeText: String(r.badge_text),
        title: String(r.title),
        description: String(r.description),
        currentPrice: Number(r.current_price),
        originalPrice: Number(r.original_price),
        driveLink: String(r.drive_link)
      };
    } catch (err) {
      return null as any; // No bundle promo found
    }
  }

  static async saveBundlePromoToDb(promo: BundlePromo): Promise<void> {
    try {
      await turso.execute({
        sql: `INSERT INTO bundle_promos 
          (id, badge_text, title, description, current_price, original_price, drive_link) 
          VALUES ('main_promo', ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
          badge_text=excluded.badge_text, title=excluded.title, description=excluded.description,
          current_price=excluded.current_price, original_price=excluded.original_price, drive_link=excluded.drive_link`,
        args: [
          promo.badgeText, promo.title, promo.description, promo.currentPrice, promo.originalPrice, promo.driveLink
        ]
      });
    } catch (e) {
      console.error('Error saving bundle promo to DB', e);
    }
  }


  // Save/Update Session in Turso
  static async updateSession(id: string, updates: Partial<CourseSession>): Promise<void> {
    try {
      const setClauses: string[] = [];
      const args: any[] = [];

      if (updates.topic !== undefined) { setClauses.push('topic = ?'); args.push(updates.topic); }
      if (updates.agenda !== undefined) { setClauses.push('agenda = ?'); args.push(updates.agenda); }
      if (updates.meetUrl !== undefined) { setClauses.push('meet_url = ?'); args.push(updates.meetUrl); }
      if (updates.recordingUrl !== undefined) { setClauses.push('recording_url = ?'); args.push(updates.recordingUrl); }
      if (updates.status !== undefined) { setClauses.push('status = ?'); args.push(updates.status); }
      if (updates.timeIST !== undefined) { setClauses.push('time_ist = ?'); args.push(updates.timeIST); }
      if (updates.batch !== undefined) { setClauses.push('batch_name = ?'); args.push(updates.batch); }
      if (updates.weekNumber !== undefined) { setClauses.push('week_number = ?'); args.push(updates.weekNumber); }
      if (updates.dayNumber !== undefined) { setClauses.push('day_number = ?'); args.push(String(updates.dayNumber)); }
      if (updates.dayCode !== undefined) { setClauses.push('day_code = ?'); args.push(updates.dayCode); }
      if (updates.dateFormatted !== undefined) { setClauses.push('date_formatted = ?'); args.push(updates.dateFormatted); }
      if (updates.dateIso !== undefined) { setClauses.push('date_iso = ?'); args.push(updates.dateIso); }
      if (updates.type !== undefined) { setClauses.push('type = ?'); args.push(updates.type); }
      if (updates.deckUrl !== undefined) { setClauses.push('deck_url = ?'); args.push(updates.deckUrl); }
      if (updates.filesDriveUrl !== undefined) { setClauses.push('files_drive_url = ?'); args.push(updates.filesDriveUrl); }
      if (updates.assignmentUrl !== undefined) { setClauses.push('assignment_url = ?'); args.push(updates.assignmentUrl); }

      if (setClauses.length > 0) {
        args.push(id);
        await turso.execute({
          sql: `UPDATE course_sessions SET ${setClauses.join(', ')}, updated_at = datetime('now') WHERE id = ?`,
          args
        });
      }

      if (updates.subtopics !== undefined) {
        await turso.execute({
          sql: `DELETE FROM session_subtopics WHERE session_id = ?`,
          args: [id]
        });
        for (let i = 0; i < updates.subtopics.length; i++) {
          await turso.execute({
            sql: `INSERT INTO session_subtopics (session_id, subtopic_text, display_order) VALUES (?, ?, ?)`,
            args: [id, updates.subtopics[i], i + 1]
          });
        }
      }

    } catch (err) {
      console.error('Failed to update session in Turso:', err);
    }
  }

  // Insert New Session into Turso
  static async addSession(session: Omit<CourseSession, 'id'>): Promise<CourseSession> {
    const id = 's-' + Date.now();
    const newSession: CourseSession = { ...session, id };

    try {
      await turso.execute({
        sql: `INSERT INTO course_sessions (id, course_id, batch_name, week_number, day_number, day_code, date_formatted, date_iso, time_ist, duration_minutes, type, topic, agenda, deck_url, files_drive_url, meet_url, recording_url, assignment_url, status)
              VALUES (?, 'course-davinci-26', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          id,
          String(session.batch || 'September 2026'),
          Number(session.weekNumber || 1),
          String(session.dayNumber),
          String(session.dayCode || 'D1'),
          String(session.dateFormatted || ''),
          String(session.dateIso || new Date().toISOString().split('T')[0]),
          String(session.timeIST || '3:30 PM'),
          Number(session.durationMinutes || 90),
          String(session.type || 'Live Class'),
          String(session.topic),
          String(session.agenda || ''),
          String(session.deckUrl || ''),
          String(session.filesDriveUrl || ''),
          String(session.meetUrl || ''),
          String(session.recordingUrl || ''),
          String(session.assignmentUrl || ''),
          String(session.status || 'upcoming')
        ]
      });
    } catch (err) {
      console.error('Failed to add session to Turso:', err);
    }

    return newSession;
  }

  // Delete Session from Turso
  static async deleteSession(id: string): Promise<void> {
    try {
      await turso.execute({
        sql: 'DELETE FROM course_sessions WHERE id = ?',
        args: [id]
      });
    } catch (err) {
      console.error('Failed to delete session from Turso:', err);
    }
  }

  // Ensure students table exists
  static async initStudentTable() {
    try {
      await turso.execute(`
        CREATE TABLE IF NOT EXISTS students (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          batch_name TEXT NOT NULL,
          enrolled_at TEXT,
          status TEXT DEFAULT 'Active',
          completed_days INTEGER DEFAULT 0,
          avatar_url TEXT
        )
      `);
    } catch (e) {
      console.warn('Turso student table init note:', e);
    }
  }

  // Fetch Students Roster from Turso
  static async getStudents(): Promise<RegisteredStudent[]> {
    try {
      try {
        await turso.execute(`ALTER TABLE users ADD COLUMN country TEXT`);
      } catch {
        // Column may already exist
      }
      let res = await turso.execute(`
        SELECT u.id, u.full_name, u.email, u.phone, u.country, u.avatar_url, u.status as user_status, u.created_at,
               (SELECT COUNT(*) FROM payment_orders p WHERE p.user_id = u.id AND p.status = 'paid' AND (p.item_type = 'course' OR p.item_type = 'bundle')) as purchases_count
        FROM users u 
        WHERE u.role = 'student'
      `);

      return res.rows.map((r: any) => {
        const isEnrolled = Number(r.purchases_count) > 0;
        
        return {
          id: String(r.id),
          name: String(r.full_name || 'Student'),
          email: String(r.email),
          phone: r.phone ? String(r.phone) : '',
          country: r.country ? String(r.country) : '—',
          batch: isEnrolled ? 'September 2026 Live Cohort' : 'Not Enrolled',
          enrolledAt: String(r.created_at || new Date().toISOString().split('T')[0]),
          status: isEnrolled ? 'Active' : 'Pending',
          completedDays: 0,
          avatar: String(r.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80')
        };
      });
    } catch (err) {
      console.warn('Failed loading students from users table:', err);
      return [];
    }
  }

  // Save / Update Student in Turso DB
  static async saveStudentToDb(student: RegisteredStudent): Promise<boolean> {
    try {
      await this.initStudentTable();
      await turso.execute({
        sql: `INSERT INTO students (
          id, name, email, batch_name, enrolled_at, status, completed_days, avatar_url
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          email = excluded.email,
          batch_name = excluded.batch_name,
          enrolled_at = excluded.enrolled_at,
          status = excluded.status,
          completed_days = excluded.completed_days,
          avatar_url = excluded.avatar_url`,
        args: [
          student.id,
          student.name,
          student.email,
          student.batch,
          student.enrolledAt || new Date().toISOString().split('T')[0],
          student.status || 'Active',
          student.completedDays || 0,
          student.avatar || ''
        ]
      });

      // Also sync edits (name, email, phone, country) back to the authoritative users table
      try {
        await turso.execute({
          sql: `UPDATE users SET full_name = ?, email = ?, phone = ?, country = ? WHERE id = ?`,
          args: [
            student.name,
            student.email,
            student.phone ? student.phone.trim() : '',
            student.country && student.country !== '—' ? student.country.trim() : '',
            student.id
          ]
        });
      } catch (userErr) {
        console.warn('Note syncing student edit to users table:', userErr);
      }

      console.log(`⚡ [Turso DB] Saved student "${student.name}" (Batch: ${student.batch}) to Turso DB!`);
      return true;
    } catch (err) {
      console.error('Failed saving student to Turso DB:', err);
      return false;
    }
  }

  // Delete Student from Turso DB
  static async deleteStudentFromDb(studentId: string): Promise<boolean> {
    try {
      await turso.execute({
        sql: `DELETE FROM students WHERE id = ?`,
        args: [studentId]
      });
      return true;
    } catch (err) {
      console.warn('Failed deleting student from Turso DB:', err);
      return false;
    }
  }

  // Fetch Payment Orders for User
  static async getUserOrders(userId: string): Promise<any[]> {
    try {
      const res = await turso.execute({
        sql: `SELECT * FROM payment_orders WHERE user_id = ? ORDER BY created_at DESC`,
        args: [userId]
      });
      return res.rows.map((r: any) => ({
        id: String(r.id),
        userId: String(r.user_id),
        razorpayOrderId: String(r.razorpay_order_id),
        amount: Number(r.amount),
        currency: String(r.currency),
        status: String(r.status),
        itemType: String(r.item_type || ''),
        itemId: String(r.item_id || ''),
        createdAt: String(r.created_at)
      }));
    } catch (err) {
      console.warn('Failed fetching orders for user:', err);
      return [];
    }
  }

  // Ensure Video Assets table exists
  static async initAssetTable() {
    try {
      await turso.execute(`
        CREATE TABLE IF NOT EXISTS video_assets (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          price REAL DEFAULT 0,
          is_free_sample INTEGER DEFAULT 0,
          file_size TEXT,
          format TEXT,
          download_url TEXT,
          audio_sample_type TEXT,
          thumbnail_url TEXT,
          description TEXT,
          downloads_count INTEGER DEFAULT 0,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } catch (e) {
      console.warn('Turso asset table init note:', e);
    }
  }

  // Fetch Video Assets Catalog from Turso DB
  static async getAssets(): Promise<VideoAsset[]> {
    try {
      await this.initAssetTable();
      let res = await turso.execute('SELECT * FROM video_assets ORDER BY created_at ASC');

      if (res.rows.length === 0) {
        return [];
      }

      return res.rows.map((r: any) => ({
        id: String(r.id),
        title: String(r.title),
        category: String(r.category || 'SFX') as any,
        price: Number(r.price || 0),
        isFreeSample: Boolean(r.is_free_sample),
        fileSize: String(r.file_size || '100 MB'),
        format: String(r.format || 'WAV / ZIP'),
        downloadUrl: String(r.download_url || ''),
        audioSampleType: r.audio_sample_type ? String(r.audio_sample_type) as any : undefined,
        thumbnail: String(r.thumbnail_url || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?auto=format&fit=crop&w=600&q=80'),
        description: String(r.description || ''),
        tags: [String(r.category || 'SFX'), 'Studio Pack'],
        downloadsCount: Number(r.downloads_count || 100)
      }));
    } catch (err) {
      console.warn('Failed loading video assets from Turso DB:', err);
      return [];
    }
  }

  // Save / Update Asset in Turso Cloud Database
  static async saveAssetToDb(asset: VideoAsset): Promise<boolean> {
    try {
      await this.initAssetTable();
      await turso.execute({
        sql: `INSERT INTO video_assets (
          id, title, category, price, is_free_sample, file_size, format, download_url, audio_sample_type, thumbnail_url, description, downloads_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          title = excluded.title,
          category = excluded.category,
          price = excluded.price,
          is_free_sample = excluded.is_free_sample,
          file_size = excluded.file_size,
          format = excluded.format,
          download_url = excluded.download_url,
          audio_sample_type = excluded.audio_sample_type,
          thumbnail_url = excluded.thumbnail_url,
          description = excluded.description,
          downloads_count = excluded.downloads_count`,
        args: [
          asset.id,
          asset.title,
          asset.category,
          asset.price || 0,
          asset.isFreeSample ? 1 : 0,
          asset.fileSize || '',
          asset.format || '',
          asset.downloadUrl || '',
          asset.audioSampleType || null,
          asset.thumbnail || '',
          asset.description || '',
          asset.downloadsCount || 0
        ]
      });
      console.log(`⚡ [Turso DB] Saved asset "${asset.title}" (Thumbnail: ${asset.thumbnail}) to Turso Cloud DB!`);
      return true;
    } catch (err) {
      console.error('Failed saving video asset to Turso DB:', err);
      return false;
    }
  }

  // Delete Video Asset from Turso Cloud Database
  static async deleteAssetFromDb(assetId: string): Promise<boolean> {
    try {
      await turso.execute({
        sql: `DELETE FROM video_assets WHERE id = ?`,
        args: [assetId]
      });
      return true;
    } catch (err) {
      console.error('Failed deleting video asset from Turso DB:', err);
      return false;
    }
  }

  // Ensure Hero Showcase Table exists
  static async initHeroTable() {
    try {
      await turso.execute(`
        CREATE TABLE IF NOT EXISTS hero_showcase (
          id TEXT PRIMARY KEY,
          tab_name TEXT NOT NULL,
          title TEXT NOT NULL,
          image_url TEXT NOT NULL,
          badge_text TEXT,
          label_1 TEXT,
          label_2 TEXT,
          label_3 TEXT,
          label_4 TEXT,
          display_order INTEGER DEFAULT 1
        )
      `);
    } catch (e) {
      console.warn('Turso hero table init note:', e);
    }
  }

  // Fetch Hero Showcase Options from Turso DB
  static async getHeroOptions(): Promise<HeroShowcaseOption[]> {
    try {
      await this.initHeroTable();
      let res = await turso.execute('SELECT * FROM hero_showcase ORDER BY display_order ASC');

      if (res.rows.length === 0) {
        return [];
      }

      return res.rows.map((r: any) => ({
        id: String(r.id),
        tabName: String(r.tab_name || 'Option'),
        title: String(r.title || ''),
        imageUrl: String(r.image_url || ''),
        badgeText: String(r.badge_text || ''),
        label1: String(r.label_1 || ''),
        label2: String(r.label_2 || ''),
        label3: String(r.label_3 || ''),
        label4: r.label_4 ? String(r.label_4) : undefined
      }));
    } catch (err) {
      console.warn('Failed loading hero options from Turso DB:', err);
      return [];
    }
  }

  // Save / Update Hero Showcase Option in Turso DB
  static async saveHeroOptionToDb(option: HeroShowcaseOption, orderIndex: number = 1): Promise<boolean> {
    try {
      await this.initHeroTable();
      await turso.execute({
        sql: `INSERT INTO hero_showcase (
          id, tab_name, title, image_url, badge_text, label_1, label_2, label_3, label_4, display_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          tab_name = excluded.tab_name,
          title = excluded.title,
          image_url = excluded.image_url,
          badge_text = excluded.badge_text,
          label_1 = excluded.label_1,
          label_2 = excluded.label_2,
          label_3 = excluded.label_3,
          label_4 = excluded.label_4,
          display_order = excluded.display_order`,
        args: [
          option.id,
          option.tabName,
          option.title,
          option.imageUrl,
          option.badgeText || '',
          option.label1 || '',
          option.label2 || '',
          option.label3 || '',
          option.label4 || '',
          orderIndex
        ]
      });
      console.log(`⚡ [Turso DB] Saved Hero Option "${option.tabName}" to Turso DB!`);
      return true;
    } catch (err) {
      console.error('Failed saving Hero Option to Turso DB:', err);
      return false;
    }
  }

  // Authenticate user against Turso Cloud Database
  static async authenticateUser(emailInput: string, passwordInput: string): Promise<UserProfile | null> {
    try {
      const cleanEmail = emailInput.trim().toLowerCase();
      const res = await turso.execute({
        sql: `SELECT id, email, password_hash, full_name, avatar_url, role FROM users WHERE LOWER(email) = ?`,
        args: [cleanEmail]
      });

      if (res.rows.length > 0) {
        const row: any = res.rows[0];
        return {
          id: String(row.id),
          name: String(row.full_name),
          email: String(row.email),
          role: (String(row.role) === 'admin' ? 'admin' : 'student') as 'admin' | 'student',
          avatar: String(row.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&q=80'),
          isEnrolled: true,
          enrolledBatch: 'September 2026 Live Cohort',
          enrolledCourses: DEFAULT_ENROLLED_COURSES
        };
      }
    } catch (err) {
      console.warn('Turso DB user auth query failed, using fallback:', err);
    }

    // Fallback removed to enforce strict backend authentication

    return null;
  }

  // ----------------------------------------------------------------------
  // COUPON CODES MANAGEMENT (Turso Cloud DB)
  // ----------------------------------------------------------------------
  static async initCouponTable() {
    try {
      await turso.execute(`
        CREATE TABLE IF NOT EXISTS coupons (
          id TEXT PRIMARY KEY,
          code TEXT UNIQUE NOT NULL,
          discount_type TEXT NOT NULL DEFAULT 'percent',
          discount_value REAL NOT NULL,
          applies_to TEXT NOT NULL DEFAULT 'all',
          max_uses INTEGER,
          used_count INTEGER DEFAULT 0,
          is_active INTEGER DEFAULT 1,
          expires_at TEXT,
          created_at DATETIME DEFAULT CURRENT_TIMESTAMP
        )
      `);
    } catch (e) {
      console.warn('Turso coupons table init note:', e);
    }
  }

  static async getCoupons(): Promise<Coupon[]> {
    try {
      await this.initCouponTable();
      const res = await turso.execute('SELECT * FROM coupons ORDER BY created_at DESC');
      return res.rows.map((r: any) => ({
        id: String(r.id),
        code: String(r.code),
        discountType: String(r.discount_type) === 'flat' ? 'flat' : 'percent',
        discountValue: Number(r.discount_value || 0),
        appliesTo: (['all', 'course', 'bundle', 'asset'].includes(String(r.applies_to))
          ? String(r.applies_to)
          : 'all') as Coupon['appliesTo'],
        maxUses: r.max_uses !== null && r.max_uses !== undefined ? Number(r.max_uses) : null,
        usedCount: Number(r.used_count || 0),
        isActive: Number(r.is_active) === 1,
        expiresAt: r.expires_at ? String(r.expires_at) : null,
        createdAt: r.created_at ? String(r.created_at) : undefined,
      }));
    } catch (err) {
      console.warn('Failed loading coupons from Turso DB:', err);
      return [];
    }
  }

  static async saveCouponToDb(coupon: Coupon): Promise<boolean> {
    try {
      await this.initCouponTable();
      await turso.execute({
        sql: `INSERT INTO coupons (
          id, code, discount_type, discount_value, applies_to, max_uses, used_count, is_active, expires_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          code = excluded.code,
          discount_type = excluded.discount_type,
          discount_value = excluded.discount_value,
          applies_to = excluded.applies_to,
          max_uses = excluded.max_uses,
          is_active = excluded.is_active,
          expires_at = excluded.expires_at`,
        args: [
          coupon.id,
          coupon.code.trim().toUpperCase(),
          coupon.discountType,
          Number(coupon.discountValue),
          coupon.appliesTo,
          coupon.maxUses !== undefined && coupon.maxUses !== null ? Number(coupon.maxUses) : null,
          Number(coupon.usedCount || 0),
          coupon.isActive ? 1 : 0,
          coupon.expiresAt || null
        ]
      });
      return true;
    } catch (err) {
      console.error('Failed saving coupon to Turso DB:', err);
      return false;
    }
  }

  static async toggleCouponActive(couponId: string, isActive: boolean): Promise<boolean> {
    try {
      await this.initCouponTable();
      await turso.execute({
        sql: 'UPDATE coupons SET is_active = ? WHERE id = ?',
        args: [isActive ? 1 : 0, couponId]
      });
      return true;
    } catch (err) {
      console.error('Failed toggling coupon status:', err);
      return false;
    }
  }

  static async deleteCouponFromDb(couponId: string): Promise<boolean> {
    try {
      await turso.execute({
        sql: 'DELETE FROM coupons WHERE id = ?',
        args: [couponId]
      });
      return true;
    } catch (err) {
      console.error('Failed deleting coupon:', err);
      return false;
    }
  }
}

