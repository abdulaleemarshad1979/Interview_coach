import React, { useState, useEffect, useRef, lazy, Suspense } from "react";
import { motion, AnimatePresence } from "motion/react";
import Navbar from "./components/Navbar";
import LandingPage from "./components/LandingPage";
import LoginPage from "./components/LoginPage";
const DashboardPage = lazy(() => import("./components/DashboardPage"));
const AnalyzePage = lazy(() => import("./components/AnalyzePage"));
const AdaptiveInterviewPage = lazy(() => import("./components/AdaptiveInterviewPage"));
const InterviewHistoryPage = lazy(() => import("./components/InterviewHistoryPage"));
const ReportPage = lazy(() => import("./components/ReportPage"));

const MeetingLobby = lazy(() => import("./components/MeetingLobby"));
const FacultyDashboardPage = lazy(() => import("./components/FacultyDashboardPage"));
const AdminDashboardPage = lazy(() => import("./components/AdminDashboardPage"));
import { StudentProfile, FacultyProfile, AdminProfile, FullAnalysisResult, InterviewQuestion, Scorecard } from "./types";
import { supabase } from "./lib/supabaseClient";
const ProfilePage = lazy(() => import("./components/ProfilePage"));
import { getApiUrl, apiFetch } from "./lib/api";


const SEO: Record<string, [string, string]> = {
  landing: ["Interview Coach | AI Mock Interviews & Group Discussion Practice", "Practise technical interviews and group discussions with an AI interviewer that asks follow-up questions and scores content and delivery with evidence."],
  login: ["Sign in | Interview Coach", "Sign in with your college portal to start AI mock interviews and group discussion practice."],
  dashboard: ["Dashboard | Interview Coach", "Your interview practice overview, recent sessions and next steps."],
  analyze: ["Resume & GitHub analysis | Interview Coach", "Analyse your resume and GitHub projects to tailor interview questions."],
  interview: ["AI mock interview | Interview Coach", "Answer by voice, get follow-up questions based on your own words and receive an evidence-based report."],
  history: ["Interview history | Interview Coach", "Resume sessions and revisit evidence-based feedback."],
  "group-discussion": ["Group discussion practice | Interview Coach", "Practise group discussions with an AI panel or classmates and get scored feedback."],
  profile: ["Your profile | Interview Coach", "Manage your student profile, GitHub link and resume."],
};

/** The app is a single-URL SPA, so each view updates the document title and description for browsers, shares and crawlers. */
function useSeo(view: string) {
  useEffect(() => {
    const [title, description] = SEO[view] || SEO.landing;
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
  }, [view]);
}

export default function App() {
  const [currentView, setCurrentView] = useState<string>(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).has("meeting") ? "group-discussion" : "landing");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [interviewKey, setInterviewKey] = useState(0); // remounts the interview page so "New interview" never shows the previous session
  useSeo(currentView);
  // Keep browser history in step with the in-app view so Back/Forward move between pages instead of leaving the app.
  const previousView = useRef(currentView);
  useEffect(() => {
    const state = window.history.state as { view?: string; sessionId?: string | null } | null;
    const same = state?.view === currentView && (state?.sessionId ?? null) === activeSessionId;
    const entry = { view: currentView, sessionId: activeSessionId };
    if (!same) {
      // Landing/login hand-offs replace the entry; real page changes add one.
      const silent = ["landing", "login"].includes(previousView.current) || ["landing", "login"].includes(currentView);
      if (silent || !state?.view) window.history.replaceState(entry, ""); else window.history.pushState(entry, "");
    }
    previousView.current = currentView;
  }, [currentView, activeSessionId]);
  useEffect(() => {
    const onPop = (event: PopStateEvent) => {
      const state = event.state as { view?: string; sessionId?: string | null } | null;
      if (!state?.view || ["landing", "login"].includes(state.view)) return;
      setActiveSessionId(state.sessionId ?? null);
      setCurrentView(state.view);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  // "Report" opens the newest completed interview (the legacy scorecard view is always empty now that
  // reports are generated per session); with none yet, show history so the next step is obvious.
  const openLatestReport = async () => {
    try {
      const res = await apiFetch("/api/interview/sessions?limit=20");
      const data = res.ok ? await res.json() : { sessions: [] };
      const latest = (data.sessions as Array<{ id: string; state: string }>).find(item => item.state === "COMPLETED");
      if (latest) { setActiveSessionId(latest.id); setCurrentView("interview"); return; }
    } catch { /* fall through to history */ }
    setCurrentView("history");
  };
  const navigate = (view: string) => {
    if (view === "report") { void openLatestReport(); return; }
    if (view === "interview") { setActiveSessionId(null); setInterviewKey(key => key + 1); }
    setCurrentView(view);
  };
  const [studentProfile, setStudentProfile] = useState<StudentProfile | null>(null);
  const [facultyProfile, setFacultyProfile] = useState<FacultyProfile | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [analysisResult, setAnalysisResult] = useState<FullAnalysisResult | null>(null);
  const [interviewQuestions, setInterviewQuestions] = useState<InterviewQuestion[]>([]);
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [scorecardHistory, setScorecardHistory] = useState<Scorecard[]>([]);

  // Sync basic student details from college portal API using Roll Number
  const syncCollegeProfile = async (rollNo: string, currentProfile: StudentProfile | null, force: boolean = false) => {
    if (!/^\d{2}[A-Z0-9]{6,}$/i.test(rollNo) || /^[a-f0-9]{24}$/i.test(rollNo)) return;
    try {
      if (!force && currentProfile?.isSynced && currentProfile?.name) {
        console.log(`[Sync bypass] Profile is already synced for Roll No: ${rollNo}`);
        return;
      }

      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      
      const headers: Record<string, string> = {
        "Content-Type": "application/json"
      };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      localStorage.removeItem("portal_pwd");
      const res = await fetch(getApiUrl(`/api/college/student/${rollNo}`), { headers });

      if (res.ok) {
        const collegeData = await res.json();
        if (collegeData && collegeData.studentId === rollNo) {
          const mergedProfile: StudentProfile = {
            ...currentProfile,
            ...collegeData,
            classSection: currentProfile?.classSection || collegeData.classSection,
            githubUsername: currentProfile?.githubUsername || collegeData.githubUsername,
            resumeFileName: currentProfile?.resumeFileName || collegeData.resumeFileName,
            // Inline base64 photos from older sessions are replaced by the served photo URL.
            profileImage: (currentProfile?.profileImage && !currentProfile.profileImage.startsWith("data:") ? currentProfile.profileImage : collegeData.profileImage) || "",
          };
          
          setStudentProfile(mergedProfile);
          try {
            localStorage.setItem(`studentProfile_${rollNo}`, JSON.stringify(mergedProfile));
            localStorage.setItem("studentProfile", JSON.stringify(mergedProfile));
          } catch { /* storage full or blocked: the server copy remains authoritative */ }

          // Also try saving/updating Supabase user metadata if signed in
          await supabase.auth.updateUser({
            data: {
              student_name: mergedProfile.name,
              class_section: mergedProfile.classSection,
              department: mergedProfile.department,
              academic_year: mergedProfile.academicYear,
              attendance: mergedProfile.attendance,
              profile_image: mergedProfile.profileImage,
              college_assessments: mergedProfile.collegeAssessments,
              is_synced: mergedProfile.isSynced
            }
          });

          // Also upsert directly to MongoDB profiles collection
          const sessionUser = session?.user;
          if (sessionUser) {
            await apiFetch("/api/profiles/upsert", {
              method: "POST",
              body: JSON.stringify({
                id: sessionUser.id,
                roll_number: mergedProfile.studentId,
                name: mergedProfile.name,
                student_name: mergedProfile.name,
                class_section: mergedProfile.classSection,
                section: mergedProfile.classSection,
                department: mergedProfile.department,
                branch: mergedProfile.department,
                attendance: mergedProfile.attendance,
                college_assessments: mergedProfile.collegeAssessments,
                is_synced: mergedProfile.isSynced,
                github_username: mergedProfile.githubUsername,
                resume_file_name: mergedProfile.resumeFileName,
                profile_image: mergedProfile.profileImage,
                avatar_url: mergedProfile.profileImage
              })
            });
          }
        }
      }
    } catch (e) {
      console.error("Failed to sync profile from college database", e);
    }
  };

  // DB-first background sync: the server checks its stored profile and refreshes the photo from the
  // portal's public photo URL. No password is needed; if no record exists the user signs in normally.
  const syncPublicPhoto = async (rollNo: string) => {
    const key = `photo_sync_${rollNo}`;
    try { if (Date.now() - Number(localStorage.getItem(key) || 0) < 6 * 3600000) return; } catch { /* storage unavailable */ }
    try {
      const res = await apiFetch("/api/college/sync-public", { method: "POST", body: "{}" });
      if (!res.ok) return;
      const data = await res.json();
      try { localStorage.setItem(key, String(Date.now())); } catch { /* ignore */ }
      if (data.profileImage) setStudentProfile(prev => prev && prev.studentId === rollNo && prev.profileImage !== data.profileImage ? { ...prev, profileImage: data.profileImage } : prev);
    } catch { /* offline: try again next load */ }
  };

  const checkAndClearStudentCache = (userId: string) => {
    const cachedUserId = localStorage.getItem("current_user_id");
    if (cachedUserId !== userId) {
      console.log("New user ID detected or cache reset. Clearing student cache...");
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && (
          key.startsWith("studentProfile") ||
          key.startsWith("analysisResult") ||
          key.startsWith("interviewQuestions") ||
          key.startsWith("scorecard") ||
          key.startsWith("assignedInterview") ||
          key.startsWith("assignedGD") ||
          key.startsWith("portal_pwd")
        )) {
          keysToRemove.push(key);
        }
      }
      keysToRemove.forEach(k => localStorage.removeItem(k));
    }
    localStorage.setItem("current_user_id", userId);
  };

  const restoreStudentDataFromMetadata = (user: any, rollNo: string) => {
    const metaAnalysis = user.user_metadata?.analysis_result;
    const metaQuestions = user.user_metadata?.interview_questions;
    const metaScorecard = user.user_metadata?.active_scorecard;
    const metaHistory = user.user_metadata?.scorecard_history;

    if (metaAnalysis) {
      setAnalysisResult(metaAnalysis);
      localStorage.setItem(`analysisResult_${rollNo}`, JSON.stringify(metaAnalysis));
      localStorage.setItem("analysisResult", JSON.stringify(metaAnalysis));
    }
    if (metaQuestions) {
      setInterviewQuestions(metaQuestions);
      localStorage.setItem(`interviewQuestions_${rollNo}`, JSON.stringify(metaQuestions));
      localStorage.setItem("interviewQuestions", JSON.stringify(metaQuestions));
    }
    if (metaScorecard) {
      setScorecard(metaScorecard);
      localStorage.setItem(`scorecard_${rollNo}`, JSON.stringify(metaScorecard));
      localStorage.setItem("scorecard", JSON.stringify(metaScorecard));
    }
    if (metaHistory) {
      setScorecardHistory(metaHistory);
      localStorage.setItem(`scorecardHistory_${rollNo}`, JSON.stringify(metaHistory));
    }
  };

  // Listen to Supabase Auth Changes on boot
  useEffect(() => {
    // Check current Supabase session
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session && session.user) {
        const isAdminUser = session.user.user_metadata?.is_admin || false;
        const isFacultyUser = session.user.user_metadata?.is_faculty || false;

        if (isAdminUser) {
          const admProfile: AdminProfile = {
            adminId: session.user.id,
            name: session.user.user_metadata?.faculty_name || "Administrator",
            email: session.user.email || "",
            isAdmin: true,
          };
          setAdminProfile(admProfile);
          setFacultyProfile(null);
          setStudentProfile(null);
          setCurrentView((prev) => (prev === "landing" || prev === "login" ? "dashboard" : prev));
        } else if (isFacultyUser) {
          const facProfile: FacultyProfile = {
            facultyId: session.user.id,
            name: session.user.user_metadata?.faculty_name || "Proctor",
            email: session.user.email || "",
            department: session.user.user_metadata?.department || "CSE",
            classSection: session.user.user_metadata?.class_section || "Section A",
            rollPrefix: session.user.user_metadata?.roll_prefix || "24P31A12",
            rollStart: session.user.user_metadata?.roll_start || 1,
            rollEnd: session.user.user_metadata?.roll_end || 30,
            isFaculty: true,
          };
          setFacultyProfile(facProfile);
          setAdminProfile(null);
          setStudentProfile(null);
          setCurrentView((prev) => (prev === "landing" || prev === "login" ? "dashboard" : prev));
        } else {
          const userRollNo = session.user.user_metadata?.roll_number || session.user.email?.split("@")[0].toUpperCase() || "STUDENT";
          checkAndClearStudentCache(session.user.id);
          const profile: StudentProfile = {
            studentId: userRollNo,
            portal: session.user.user_metadata?.college_portal,
            githubUsername: session.user.user_metadata?.github_username,
            resumeFileName: session.user.user_metadata?.resume_file_name,
            name: session.user.user_metadata?.student_name,
            classSection: session.user.user_metadata?.class_section,
            department: session.user.user_metadata?.department || session.user.user_metadata?.branch,
            academicYear: session.user.user_metadata?.academic_year,
            attendance: session.user.user_metadata?.attendance,
            profileImage: session.user.user_metadata?.profile_image,
            collegeAssessments: session.user.user_metadata?.college_assessments,
            isSynced: session.user.user_metadata?.is_synced,
          };

          const storedInterview = localStorage.getItem(`assignedInterview_${userRollNo}`);
          const storedGD = localStorage.getItem(`assignedGD_${userRollNo}`);
          if (storedInterview) {
            try {
              const parsed = JSON.parse(storedInterview);
              profile.assignedInterviewTopic = parsed.topic;
              profile.assignedInterviewDifficulty = parsed.difficulty;
            } catch {}
          }
          if (storedGD) {
            try {
              const parsed = JSON.parse(storedGD);
              profile.assignedGDTopic = parsed.topic;
              profile.assignedGDRoomCode = parsed.roomCode;
            } catch {}
          }

          const storedProfileStr = localStorage.getItem(`studentProfile_${userRollNo}`) || localStorage.getItem("studentProfile");
          if (storedProfileStr) {
            try {
              const storedProfile = JSON.parse(storedProfileStr);
              if (storedProfile.studentId === userRollNo) {
                Object.assign(profile, storedProfile);
                if (!profile.profileImage || profile.profileImage.startsWith("data:")) profile.profileImage = session.user.user_metadata?.profile_image;
              }
            } catch (e) {}
          }

          setStudentProfile(profile);
          setFacultyProfile(null);
          setAdminProfile(null);
          setCurrentView((prev) => (prev === "landing" || prev === "login" ? "dashboard" : prev));
          restoreStudentDataFromMetadata(session.user, userRollNo);
          syncCollegeProfile(userRollNo, profile);
          void syncPublicPhoto(userRollNo);
        }
      }
    });

    // Listen to changes in authentication state
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && session.user) {
        const isAdminUser = session.user.user_metadata?.is_admin || false;
        const isFacultyUser = session.user.user_metadata?.is_faculty || false;

        if (isAdminUser) {
          const admProfile: AdminProfile = {
            adminId: session.user.id,
            name: session.user.user_metadata?.faculty_name || "Administrator",
            email: session.user.email || "",
            isAdmin: true,
          };
          setAdminProfile(admProfile);
          setFacultyProfile(null);
          setStudentProfile(null);
          setCurrentView((prev) => (prev === "landing" || prev === "login" ? "dashboard" : prev));
        } else if (isFacultyUser) {
          const facProfile: FacultyProfile = {
            facultyId: session.user.id,
            name: session.user.user_metadata?.faculty_name || "Proctor",
            email: session.user.email || "",
            department: session.user.user_metadata?.department || "CSE",
            classSection: session.user.user_metadata?.class_section || "Section A",
            rollPrefix: session.user.user_metadata?.roll_prefix || "24P31A12",
            rollStart: session.user.user_metadata?.roll_start || 1,
            rollEnd: session.user.user_metadata?.roll_end || 30,
            isFaculty: true,
          };
          setFacultyProfile(facProfile);
          setAdminProfile(null);
          setStudentProfile(null);
          setCurrentView((prev) => (prev === "landing" || prev === "login" ? "dashboard" : prev));
        } else {
          const userRollNo = session.user.user_metadata?.roll_number || session.user.email?.split("@")[0].toUpperCase() || "STUDENT";
          checkAndClearStudentCache(session.user.id);
          const profile: StudentProfile = {
            studentId: userRollNo,
            portal: session.user.user_metadata?.college_portal,
            githubUsername: session.user.user_metadata?.github_username,
            resumeFileName: session.user.user_metadata?.resume_file_name,
            name: session.user.user_metadata?.student_name,
            classSection: session.user.user_metadata?.class_section,
            department: session.user.user_metadata?.department || session.user.user_metadata?.branch,
            academicYear: session.user.user_metadata?.academic_year,
            attendance: session.user.user_metadata?.attendance,
            profileImage: session.user.user_metadata?.profile_image,
            collegeAssessments: session.user.user_metadata?.college_assessments,
            isSynced: session.user.user_metadata?.is_synced,
          };

          const storedInterview = localStorage.getItem(`assignedInterview_${userRollNo}`);
          const storedGD = localStorage.getItem(`assignedGD_${userRollNo}`);
          if (storedInterview) {
            try {
              const parsed = JSON.parse(storedInterview);
              profile.assignedInterviewTopic = parsed.topic;
              profile.assignedInterviewDifficulty = parsed.difficulty;
            } catch {}
          }
          if (storedGD) {
            try {
              const parsed = JSON.parse(storedGD);
              profile.assignedGDTopic = parsed.topic;
              profile.assignedGDRoomCode = parsed.roomCode;
            } catch {}
          }

          const storedProfileStr = localStorage.getItem(`studentProfile_${userRollNo}`) || localStorage.getItem("studentProfile");
          if (storedProfileStr) {
            try {
              const storedProfile = JSON.parse(storedProfileStr);
              if (storedProfile.studentId === userRollNo) {
                Object.assign(profile, storedProfile);
              }
            } catch (e) {}
          }

          setStudentProfile(profile);
          setFacultyProfile(null);
          setAdminProfile(null);
          setCurrentView((prev) => (prev === "landing" || prev === "login" ? "dashboard" : prev));
          restoreStudentDataFromMetadata(session.user, userRollNo);
          syncCollegeProfile(userRollNo, profile);
        }
      } else {
        setStudentProfile(null);
        setFacultyProfile(null);
        setAdminProfile(null);
        setCurrentView(new URLSearchParams(window.location.search).has("meeting") ? "group-discussion" : "landing");
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);


  // Sync user-specific data from local storage when student profile changes
  useEffect(() => {
    if (studentProfile) {
      const studentId = studentProfile.studentId;
      try {
        const storedAnalysis = localStorage.getItem(`analysisResult_${studentId}`) || localStorage.getItem("analysisResult");
        const storedQuestions = localStorage.getItem(`interviewQuestions_${studentId}`) || localStorage.getItem("interviewQuestions");
        const storedScorecard = localStorage.getItem(`scorecard_${studentId}`) || localStorage.getItem("scorecard");
        const storedHistory = localStorage.getItem(`scorecardHistory_${studentId}`);

        if (storedAnalysis) {
          setAnalysisResult(JSON.parse(storedAnalysis));
          localStorage.setItem(`analysisResult_${studentId}`, storedAnalysis);
        } else {
          setAnalysisResult(null);
        }

        if (storedQuestions) {
          setInterviewQuestions(JSON.parse(storedQuestions));
          localStorage.setItem(`interviewQuestions_${studentId}`, storedQuestions);
        } else {
          setInterviewQuestions([]);
        }

        if (storedScorecard) {
          const parsed = JSON.parse(storedScorecard);
          setScorecard(parsed);
          localStorage.setItem(`scorecard_${studentId}`, storedScorecard);
        } else {
          setScorecard(null);
        }

        if (storedHistory) {
          setScorecardHistory(JSON.parse(storedHistory));
        } else if (storedScorecard) {
          const parsed = JSON.parse(storedScorecard);
          setScorecardHistory([parsed]);
          localStorage.setItem(`scorecardHistory_${studentId}`, JSON.stringify([parsed]));
        } else {
          setScorecardHistory([]);
        }
      } catch (e) {
        console.error("Failed to parse local storage cache for user", studentId, e);
      }
    } else {
      setAnalysisResult(null);
      setInterviewQuestions([]);
      setScorecard(null);
      setScorecardHistory([]);
    }
  }, [studentProfile]);

  // Login Success Event
  const handleLoginSuccess = (displayName: string, email?: string) => {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        const isAdminUser = user.user_metadata?.is_admin || false;
        const isFacultyUser = user.user_metadata?.is_faculty || false;

        if (isAdminUser) {
          const admProfile: AdminProfile = {
            adminId: user.id,
            name: user.user_metadata?.faculty_name || displayName,
            email: user.email || email || "",
            isAdmin: true,
          };
          setAdminProfile(admProfile);
          setFacultyProfile(null);
          setStudentProfile(null);
          localStorage.setItem("adminProfile", JSON.stringify(admProfile));
        } else if (isFacultyUser) {
          const facProfile: FacultyProfile = {
            facultyId: user.id,
            name: user.user_metadata?.faculty_name || displayName,
            email: user.email || email || "",
            department: user.user_metadata?.department || "CSE",
            classSection: user.user_metadata?.class_section || "Section A",
            rollPrefix: user.user_metadata?.roll_prefix || "24P31A12",
            rollStart: user.user_metadata?.roll_start || 1,
            rollEnd: user.user_metadata?.roll_end || 30,
            isFaculty: true,
          };
          setFacultyProfile(facProfile);
          setAdminProfile(null);
          setStudentProfile(null);
          localStorage.setItem("facultyProfile", JSON.stringify(facProfile));
        } else {
          const userRollNo = user.user_metadata?.roll_number || displayName;
          const profile: StudentProfile = {
            studentId: userRollNo,
            portal: user.user_metadata?.college_portal,
            githubUsername: user.user_metadata?.github_username,
            resumeFileName: user.user_metadata?.resume_file_name,
            name: user.user_metadata?.student_name || displayName,
            classSection: user.user_metadata?.class_section || "Section A",
            department: user.user_metadata?.department || user.user_metadata?.branch,
            academicYear: user.user_metadata?.academic_year,
            attendance: user.user_metadata?.attendance,
            profileImage: user.user_metadata?.profile_image,
            collegeAssessments: user.user_metadata?.college_assessments,
            isSynced: user.user_metadata?.is_synced,
          };

          const storedInterview = localStorage.getItem(`assignedInterview_${userRollNo}`);
          const storedGD = localStorage.getItem(`assignedGD_${userRollNo}`);
          if (storedInterview) {
            try {
              const parsed = JSON.parse(storedInterview);
              profile.assignedInterviewTopic = parsed.topic;
              profile.assignedInterviewDifficulty = parsed.difficulty;
            } catch {}
          }
          if (storedGD) {
            try {
              const parsed = JSON.parse(storedGD);
              profile.assignedGDTopic = parsed.topic;
              profile.assignedGDRoomCode = parsed.roomCode;
            } catch {}
          }

          setStudentProfile(profile);
          setFacultyProfile(null);
          setAdminProfile(null);
          localStorage.setItem("studentProfile", JSON.stringify(profile));
          localStorage.setItem(`studentProfile_${userRollNo}`, JSON.stringify(profile));
          syncCollegeProfile(userRollNo, profile);
        }
        setCurrentView(new URLSearchParams(window.location.search).has("meeting") ? "group-discussion" : "dashboard");
      }
    });
  };


  // Logout Event
  const handleLogout = async () => {
    await supabase.auth.signOut();
    setStudentProfile(null);
    setFacultyProfile(null);
    setAdminProfile(null);
    setAnalysisResult(null);
    setInterviewQuestions([]);
    setScorecard(null);
    setScorecardHistory([]);

    // Clear ALL student cache keys from localStorage
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (
        key.startsWith("studentProfile") ||
        key.startsWith("analysisResult") ||
        key.startsWith("interviewQuestions") ||
        key.startsWith("scorecard") ||
        key.startsWith("assignedInterview") ||
        key.startsWith("assignedGD") ||
        key.startsWith("portal_pwd") ||
        key.startsWith("adminProfile") ||
        key.startsWith("facultyProfile")
      )) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k));
    localStorage.removeItem("current_user_id");

    setCurrentView("landing");
  };



  // Analysis success callback
  const handleAnalysisSuccess = async (result: FullAnalysisResult, githubUser: string, fileName: string) => {
    setAnalysisResult(result);
    localStorage.setItem("analysisResult", JSON.stringify(result));
    if (studentProfile) {
      localStorage.setItem(`analysisResult_${studentProfile.studentId}`, JSON.stringify(result));
    }

    if (studentProfile) {
      const updatedProfile: StudentProfile = {
        ...studentProfile,
        githubUsername: githubUser,
        resumeFileName: fileName
      };
      setStudentProfile(updatedProfile);
      localStorage.setItem("studentProfile", JSON.stringify(updatedProfile));
    }

    try {
      await supabase.auth.updateUser({
        data: {
          github_username: githubUser,
          resume_file_name: fileName,
          analysis_result: result
        }
      });

      // Also upsert directly to MongoDB profiles collection
      const session = await supabase.auth.getSession();
      const sessionUser = session.data.session?.user;
      if (sessionUser) {
        await apiFetch("/api/profiles/upsert", {
          method: "POST",
          body: JSON.stringify({
            id: sessionUser.id,
            github_username: githubUser,
            resume_file_name: fileName
          })
        });
      }
    } catch (e) {
      console.error("Failed to update user metadata in Supabase", e);
    }
  };

  // Questions generation callback
  const handleQuestionsGenerated = (questions: InterviewQuestion[]) => {
    setInterviewQuestions(questions);
    localStorage.setItem("interviewQuestions", JSON.stringify(questions));
    if (studentProfile) {
      localStorage.setItem(`interviewQuestions_${studentProfile.studentId}`, JSON.stringify(questions));
      supabase.auth.updateUser({
        data: {
          interview_questions: questions
        }
      }).catch(e => console.error("Error saving questions to Supabase metadata", e));
    }
  };

  // Scorecard completed callback
  const handleInterviewComplete = (scorecardReport: Scorecard) => {
    setScorecard(scorecardReport);
    localStorage.setItem("scorecard", JSON.stringify(scorecardReport));
    if (studentProfile) {
      localStorage.setItem(`scorecard_${studentProfile.studentId}`, JSON.stringify(scorecardReport));
      
      setScorecardHistory((prev) => {
        const updated = [scorecardReport, ...prev.filter((h) => h.id !== scorecardReport.id)];
        localStorage.setItem(`scorecardHistory_${studentProfile.studentId}`, JSON.stringify(updated));

        supabase.auth.updateUser({
          data: {
            active_scorecard: scorecardReport,
            scorecard_history: updated
          }
        }).catch(e => console.error("Error saving scorecards to Supabase metadata", e));

        return updated;
      });
    }
  };

  // View-switching router logic
  const renderActiveView = () => {
    switch (currentView) {
      case "landing":
        return (
          <LandingPage
            onNavigate={navigate}
            isLoggedIn={!!studentProfile || !!facultyProfile || !!adminProfile}
          />
        );
      case "login":
        return (
          <LoginPage
            onLoginSuccess={handleLoginSuccess}
          />
        );
      case "dashboard":
        if (adminProfile) {
          return (
            <AdminDashboardPage
              adminProfile={adminProfile}
              onNavigate={navigate}
            />
          );
        }
        if (facultyProfile) {
          return (
            <FacultyDashboardPage
              facultyProfile={facultyProfile}
              onNavigate={navigate}
            />
          );
        }
        return studentProfile ? (
          <DashboardPage
            studentProfile={studentProfile}
            scorecard={scorecard}
            analysisResult={analysisResult}
            onNavigate={navigate}
            onOpenSession={id => { setActiveSessionId(id); setCurrentView("interview"); }}
          />
        ) : (
          <LoginPage onLoginSuccess={handleLoginSuccess} />
        );
      case "analyze":
        return studentProfile ? (
          <AnalyzePage
            studentProfile={studentProfile}
            analysisResult={analysisResult}
            onAnalysisSuccess={handleAnalysisSuccess}
            onQuestionsGenerated={handleQuestionsGenerated}
            onNavigate={navigate}
          />
        ) : (
          <LoginPage onLoginSuccess={handleLoginSuccess} />
        );
      case "interview":
        return studentProfile ? (
          <AdaptiveInterviewPage
            key={`${activeSessionId ?? "new"}-${interviewKey}`}
            studentProfile={studentProfile}
            analysisResult={analysisResult}
            sessionId={activeSessionId}
            onNavigate={navigate}
          />
        ) : (
          <LoginPage onLoginSuccess={handleLoginSuccess} />
        );
      case "history":
        return studentProfile ? <InterviewHistoryPage onNavigate={navigate} onSelect={id => { setActiveSessionId(id); setCurrentView("interview"); }} /> : <LoginPage onLoginSuccess={handleLoginSuccess} />;
      case "report":
        return (
          <ReportPage
            scorecard={scorecard}
            onNavigate={navigate}
          />
        );
      case "group-discussion":
        if (adminProfile) return <MeetingLobby studentProfile={{ studentId: adminProfile.adminId, name: adminProfile.name }} onNavigate={navigate} />;
        if (facultyProfile) {
          return (
            <MeetingLobby
              studentProfile={{ studentId: facultyProfile.facultyId, name: facultyProfile.name } as any}
              onNavigate={navigate}
            />
          );
        }
        return studentProfile ? (
          <MeetingLobby
            studentProfile={studentProfile}
            onNavigate={navigate}
          />
        ) : (
          <LoginPage onLoginSuccess={handleLoginSuccess} />
        );

      case "profile":
        return studentProfile ? (
          <ProfilePage
            studentProfile={studentProfile}
            scorecard={scorecard}
            scorecardHistory={scorecardHistory}
            onOpenSession={id => { setActiveSessionId(id); setCurrentView("interview"); }}
            onSyncPortalDetails={async (password: string) => {
              const { data: { user } } = await supabase.auth.getUser();
              const portal = user?.user_metadata?.college_portal || studentProfile.portal;
              if (portal !== "aus" && portal !== "acet") throw new Error("Sign in through your college portal before syncing.");
              const response = await apiFetch("/api/college/sync-portal", { method: "POST",
                body: JSON.stringify({ rollNo: studentProfile.studentId, password, portal }) });
              const data = await response.json().catch(() => ({}));
              if (!response.ok) throw new Error(data.error || "College profile sync failed. Please try again.");
              const mergedProfile = { ...studentProfile, ...data };
              setStudentProfile(mergedProfile);
              localStorage.setItem("studentProfile", JSON.stringify(mergedProfile));
              localStorage.setItem(`studentProfile_${studentProfile.studentId}`, JSON.stringify(mergedProfile));
              return true;
            }}
            onProfileUpdate={(updatedProfile) => {
              setStudentProfile(updatedProfile);
              localStorage.setItem("studentProfile", JSON.stringify(updatedProfile));
              localStorage.setItem(`studentProfile_${updatedProfile.studentId}`, JSON.stringify(updatedProfile));
              
              // Try updating Supabase User metadata if authenticated
              supabase.auth.updateUser({
                data: {
                  student_name: updatedProfile.name,
                  class_section: updatedProfile.classSection,
                  department: updatedProfile.department,
                  academic_year: updatedProfile.academicYear,
                  attendance: updatedProfile.attendance,
                  profile_image: updatedProfile.profileImage,
                  college_assessments: updatedProfile.collegeAssessments,
                  is_synced: updatedProfile.isSynced
                }
              }).catch(e => console.error("Error saving updated profile to supabase metadata", e));

              // Also upsert directly to MongoDB profiles collection
              supabase.auth.getSession().then(({ data: { session } }) => {
                if (session?.user) {
                  apiFetch("/api/profiles/upsert", {
                    method: "POST",
                    body: JSON.stringify({
                      id: session.user.id,
                      roll_number: updatedProfile.studentId,
                      name: updatedProfile.name,
                      student_name: updatedProfile.name,
                      class_section: updatedProfile.classSection,
                      section: updatedProfile.classSection,
                      department: updatedProfile.department,
                      branch: updatedProfile.department,
                      attendance: updatedProfile.attendance,
                      college_assessments: updatedProfile.collegeAssessments,
                      is_synced: updatedProfile.isSynced,
                      github_username: updatedProfile.githubUsername,
                      resume_file_name: updatedProfile.resumeFileName
                    })
                  }).catch((err) => {
                    console.error("Error upserting profile table to MongoDB:", err);
                  });
                }
              });
            }}
            onNavigate={navigate}
          />
        ) : (
          <LoginPage onLoginSuccess={handleLoginSuccess} />
        );
      default:
        return (
          <LandingPage
            onNavigate={navigate}
            isLoggedIn={!!studentProfile || !!facultyProfile || !!adminProfile}
          />
        );
    }
  };

  // Modern subtle page transition settings
  const pageTransitionVariants = {
    initial: { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -10 }
  };

  return (
    <div id="main-app-container" className="min-h-screen bg-brand-bg text-gray-100 flex flex-col font-sans selection:bg-brand-primary selection:text-brand-bg relative antialiased">
      {/* Universal header navigation */}
      <Navbar
        studentProfile={studentProfile}
        facultyProfile={facultyProfile}
        adminProfile={adminProfile}
        currentView={currentView}
        onNavigate={navigate}
        onLogout={handleLogout}
      />


      {/* Primary animated main stage content */}
      <main className="flex-1 w-full relative">
        <AnimatePresence mode="wait">
          <motion.div
            key={currentView}
            variants={pageTransitionVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            transition={{ duration: 0.35, ease: "easeInOut" }}
            className="w-full h-full"
          >
            <Suspense fallback={<div className="coach-page" role="status">Loading your workspace…</div>}>{renderActiveView()}</Suspense>
          </motion.div>
        </AnimatePresence>
      </main>


    </div>

  );
}

// Modified by Frontend Engineer agent for Task run-3e9897-IC-103 at 2026-07-07 11:13:39
