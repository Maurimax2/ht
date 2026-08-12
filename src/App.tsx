import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from '@/app/AppShell';
import { ThemeProvider } from '@/app/ThemeProvider';
import { ErrorBoundary } from '@/app/ErrorBoundary';
import { ToastProvider } from '@/components/ui/primitives';
import { useDbReady, useSettings } from '@/hooks/useData';
import { Skeleton } from '@/components/ui/primitives';
import { Page } from '@/components/ui/layout';

/* Route-level code splitting keeps the first paint small on a phone. */
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Onboarding = lazy(() => import('@/pages/Onboarding'));
const PlanToday = lazy(() => import('@/pages/plan/PlanToday'));
const PlanWeek = lazy(() => import('@/pages/plan/PlanWeek'));
const PlanMonth = lazy(() => import('@/pages/plan/PlanMonth'));
const PlanRoadmap = lazy(() => import('@/pages/plan/PlanRoadmap'));
const PlanTimeline = lazy(() => import('@/pages/plan/PlanTimeline'));
const PlanCalendar = lazy(() => import('@/pages/plan/PlanCalendar'));
const StudyHub = lazy(() => import('@/pages/study/StudyHub'));
const StudyStart = lazy(() => import('@/pages/study/StudyStart'));
const StudyActive = lazy(() => import('@/pages/study/StudyActive'));
const StudyComplete = lazy(() => import('@/pages/study/StudyComplete'));
const StudyRevision = lazy(() => import('@/pages/study/StudyRevision'));
const StudyFlashcards = lazy(() => import('@/pages/study/StudyFlashcards'));
const StudyQuestions = lazy(() => import('@/pages/study/StudyQuestions'));
const StudyExam = lazy(() => import('@/pages/study/StudyExam'));
const Progress = lazy(() => import('@/pages/progress/Progress'));
const Analytics = lazy(() => import('@/pages/progress/Analytics'));
const Reviews = lazy(() => import('@/pages/progress/Reviews'));
const LongTerm = lazy(() => import('@/pages/progress/LongTerm'));
const Library = lazy(() => import('@/pages/library/Library'));
const SubjectDetail = lazy(() => import('@/pages/library/SubjectDetail'));
const ChapterDetail = lazy(() => import('@/pages/library/ChapterDetail'));
const Notes = lazy(() => import('@/pages/library/Notes'));
const NoteEditor = lazy(() => import('@/pages/library/NoteEditor'));
const Resources = lazy(() => import('@/pages/library/Resources'));
const Concepts = lazy(() => import('@/pages/library/Concepts'));
const Mistakes = lazy(() => import('@/pages/library/Mistakes'));
const QuestionBank = lazy(() => import('@/pages/library/QuestionBank'));
const Exams = lazy(() => import('@/pages/library/Exams'));
const Clinical = lazy(() => import('@/pages/library/Clinical'));
const VoiceNotes = lazy(() => import('@/pages/library/VoiceNotes'));
const Search = lazy(() => import('@/pages/Search'));
const Settings = lazy(() => import('@/pages/settings/Settings'));
const DataSettings = lazy(() => import('@/pages/settings/DataSettings'));
const NotFound = lazy(() => import('@/pages/NotFound'));

function RouteFallback() {
  return (
    <Page>
      <Skeleton className="mb-4 h-8 w-2/3" />
      <Skeleton className="mb-3 h-28 w-full" />
      <Skeleton className="mb-3 h-20 w-full" />
      <Skeleton className="h-20 w-full" />
    </Page>
  );
}

/**
 * Until onboarding is finished the app has nothing meaningful to show, so
 * every route redirects into it. The reverse guard stops a finished student
 * landing back on the welcome screen.
 */
function OnboardingGate({ children }: { children: React.ReactNode }) {
  const settings = useSettings();
  const ready = useDbReady();
  const location = useLocation();

  if (!ready) return <RouteFallback />;

  if (!settings.onboardingCompleted && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }
  if (settings.onboardingCompleted && location.pathname === '/onboarding') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <ThemeProvider>
          <ToastProvider>
            <OnboardingGate>
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/onboarding" element={<Onboarding />} />

                  {/* The running-session screen is full-bleed: no shell chrome. */}
                  <Route path="/study/active" element={<StudyActive />} />
                  <Route path="/study/exam/:attemptId" element={<StudyExam />} />

                  <Route element={<AppShell />}>
                    <Route index element={<Dashboard />} />

                    <Route path="plan">
                      <Route index element={<PlanToday />} />
                      <Route path="today" element={<Navigate to="/plan" replace />} />
                      <Route path="week" element={<PlanWeek />} />
                      <Route path="month" element={<PlanMonth />} />
                      <Route path="roadmap" element={<PlanRoadmap />} />
                      <Route path="timeline" element={<PlanTimeline />} />
                      <Route path="calendar" element={<PlanCalendar />} />
                    </Route>

                    <Route path="study">
                      <Route index element={<StudyHub />} />
                      <Route path="start" element={<StudyStart />} />
                      <Route path="revision" element={<StudyRevision />} />
                      <Route path="flashcards" element={<StudyFlashcards />} />
                      <Route path="questions" element={<StudyQuestions />} />
                      <Route path="complete" element={<StudyComplete />} />
                    </Route>

                    <Route path="progress">
                      <Route index element={<Progress />} />
                      <Route path="analytics" element={<Analytics />} />
                      <Route path="reviews" element={<Reviews />} />
                      <Route path="objective" element={<LongTerm />} />
                    </Route>

                    <Route path="library">
                      <Route index element={<Library />} />
                      <Route path="subjects/:subjectId" element={<SubjectDetail />} />
                      <Route path="chapters/:chapterId" element={<ChapterDetail />} />
                      <Route path="notes" element={<Notes />} />
                      <Route path="notes/:noteId" element={<NoteEditor />} />
                      <Route path="resources" element={<Resources />} />
                      <Route path="concepts" element={<Concepts />} />
                      <Route path="mistakes" element={<Mistakes />} />
                      <Route path="questions" element={<QuestionBank />} />
                      <Route path="exams" element={<Exams />} />
                      <Route path="clinical" element={<Clinical />} />
                      <Route path="voice" element={<VoiceNotes />} />
                    </Route>

                    <Route path="search" element={<Search />} />
                    <Route path="settings">
                      <Route index element={<Settings />} />
                      <Route path="data" element={<DataSettings />} />
                    </Route>

                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </Suspense>
            </OnboardingGate>
          </ToastProvider>
        </ThemeProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
