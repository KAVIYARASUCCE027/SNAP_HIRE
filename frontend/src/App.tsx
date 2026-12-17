import React, { Suspense, lazy } from 'react';
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { Sparkles, ArrowLeft } from 'lucide-react';
import ProtectedRoute from './components/auth/ProtectedRoute';
import DocumentTitle from './components/layout/DocumentTitle';
import { ToastProvider } from './contexts/ToastContext';

// Layouts
import PublicLayout from './layouts/PublicLayout';
import CandidateLayout from './layouts/CandidateLayout';
import RecruiterLayout from './layouts/RecruiterLayout';
import AdminLayout from './layouts/AdminLayout';

// Public & Auth Pages (Eager loaded for better initial LCP, or lazy loaded)
import Home from './pages/Home';
import Login from './pages/auth/Login';
import LoginRecruiter from './pages/auth/LoginRecruiter';
import GoogleCallback from './pages/auth/GoogleCallback';
import Register from './pages/auth/RegisterRoleSelect';
import RegisterCandidate from './pages/auth/RegisterCandidate';
import RegisterRecruiter from './pages/auth/RegisterRecruiter';
import ForgotPassword from './pages/auth/ForgotPassword';
import VerifyOTP from './pages/auth/VerifyOTP';
import ResetPassword from './pages/auth/ResetPassword';
import Unauthorized from './pages/auth/Unauthorized';
import About from './pages/public/About';
import Companies from './pages/public/Companies';
import Careers from './pages/public/Careers';

// Lazy-loaded Pages (To optimize bundle size)
const JobMarketplace = lazy(() => import('./pages/jobs/JobMarketplace'));
const JobDetails = lazy(() => import('./pages/jobs/JobDetails'));

const CandidateDashboard = lazy(() => import('./pages/candidate/CandidateDashboard'));
const CandidateProfile = lazy(() => import('./pages/candidate/profile/CandidateProfile'));
const ResumeManagement = lazy(() => import('./pages/candidate/resumes/ResumeManagement'));
const MyApplications = lazy(() => import('./pages/candidate/applications/MyApplications'));
const ApplicationDetails = lazy(() => import('./pages/candidate/applications/ApplicationDetails'));
const CandidateInterviews = lazy(() => import('./pages/candidate/interviews/CandidateInterviews'));
const CandidateAI = lazy(() => import('./pages/candidate/ai/CandidateAI'));
const SavedJobs = lazy(() => import('./pages/candidate/jobs/SavedJobs'));
const CandidateAssessments = lazy(() => import('./pages/candidate/assessments/CandidateAssessments'));
const ProctoredExam = lazy(() => import('./pages/candidate/assessments/ProctoredExam'));

const RecruiterDashboard = lazy(() => import('./pages/recruiter/RecruiterDashboard'));
const RecruiterJobs = lazy(() => import('./pages/recruiter/jobs/RecruiterJobs'));
const CreateJob = lazy(() => import('./pages/recruiter/jobs/CreateJob'));
const RecruiterApplications = lazy(() => import('./pages/recruiter/applications/RecruiterApplications'));
const AtsDetailView = lazy(() => import('./pages/recruiter/applications/AtsDetailView'));
const RecruiterInterviews = lazy(() => import('./pages/recruiter/interviews/RecruiterInterviews'));
const RecruiterAssessments = lazy(() => import('./pages/recruiter/assessments/RecruiterAssessments'));
const AssessmentBuilder = lazy(() => import('./pages/recruiter/assessments/AssessmentBuilder'));
const AssessmentPreview = lazy(() => import('./pages/recruiter/assessments/AssessmentPreview'));
const AssessmentMonitor = lazy(() => import('./pages/recruiter/assessments/AssessmentMonitor'));

const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));

const NotificationsPage = lazy(() => import('./pages/notifications/NotificationsPage'));

const LoadingFallback = () => (
  <div className="flex justify-center items-center" style={{ height: '50vh' }}>
    <span className="spinner spinner-lg"></span>
  </div>
);

// Placeholder pages for routes not built yet — every route below still needs its real feature,
// this just replaces a previously bare, unstyled stub with something that looks intentional.
const Placeholder = ({ title }: { title: string }) => {
  const navigate = useNavigate();
  return (
    <div className="route-placeholder">
      <div className="route-placeholder-inner">
        <div className="route-placeholder-icon"><Sparkles size={28} /></div>
        <div className="route-placeholder-badge">Coming Soon</div>
        <h1 className="route-placeholder-title">{title}</h1>
        <p className="route-placeholder-text">We're still building this page. Check back soon — in the meantime, everything else in SnapHire is ready to use.</p>
        <button onClick={() => navigate(-1)} className="btn btn-outline">
          <ArrowLeft size={15} /> Go Back
        </button>
      </div>
    </div>
  );
};

const App: React.FC = () => {
  return (
    <ToastProvider>
      <DocumentTitle />
      <Suspense fallback={<LoadingFallback />}>
        <Routes>
          {/* Public Routes */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Home />} />
            <Route path="/about" element={<About />} />
            <Route path="/companies" element={<Companies />} />
            <Route path="/careers" element={<Careers />} />
            <Route path="/features" element={<Navigate to="/about" replace />} />
            <Route path="/how-it-works" element={<Navigate to="/careers" replace />} />
            <Route path="/terms" element={<Placeholder title="Terms of Service" />} />
            <Route path="/privacy" element={<Placeholder title="Privacy Policy" />} />
            
            <Route path="/jobs" element={<JobMarketplace />} />
            <Route path="/jobs/:jobId" element={<JobDetails />} />

            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/verify-otp" element={<VerifyOTP />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/unauthorized" element={<Unauthorized />} />
          </Route>

          {/* Sign-in / sign-up screens are full-page layouts with their own logo (AuthLayout and the
              role picker are min-height: 100vh), so they sit outside the public navbar and footer —
              under them, the page showed two SnapHire logos and a footer below a full-height form. */}
          <Route path="/login" element={<Login />} />
          <Route path="/login/candidate" element={<Login />} />
          <Route path="/login/recruiter" element={<LoginRecruiter />} />
          {/* Where auth-service brings the browser back after "Continue with Google". */}
          <Route path="/auth/google/callback" element={<GoogleCallback />} />
          <Route path="/register" element={<Register />} />
          <Route path="/register/candidate" element={<RegisterCandidate />} />
          <Route path="/register/recruiter" element={<RegisterRecruiter />} />

          {/* Candidate Routes */}
          <Route path="/candidate" element={<Navigate to="/candidate/dashboard" replace />} />
          <Route element={<ProtectedRoute allowedRoles={['CANDIDATE']}><CandidateLayout /></ProtectedRoute>}>
            <Route path="/candidate/dashboard" element={<CandidateDashboard />} />
            <Route path="/candidate/profile" element={<CandidateProfile />} />
            <Route path="/candidate/jobs" element={<JobMarketplace />} />
            <Route path="/candidate/jobs/:jobId" element={<JobDetails />} />
            <Route path="/candidate/resume" element={<ResumeManagement />} />
            <Route path="/candidate/resumes" element={<ResumeManagement />} />
            <Route path="/candidate/applications" element={<MyApplications />} />
            <Route path="/candidate/applications/:applicationId" element={<ApplicationDetails />} />
            <Route path="/candidate/interviews" element={<CandidateInterviews />} />
            <Route path="/candidate/ai" element={<CandidateAI />} />
            <Route path="/candidate/saved-jobs" element={<SavedJobs />} />
            <Route path="/candidate/assessments" element={<CandidateAssessments />} />
            <Route path="/candidate/notifications" element={<NotificationsPage />} />
            <Route path="/candidate/settings" element={<Placeholder title="Settings" />} />
          </Route>

          {/* The proctored exam runs full screen, outside the dashboard chrome. */}
          <Route
            path="/candidate/assessments/:assignmentId/exam"
            element={<ProtectedRoute allowedRoles={['CANDIDATE']}><ProctoredExam /></ProtectedRoute>}
          />

          {/* Recruiter Routes */}
          <Route path="/recruiter" element={<Navigate to="/recruiter/dashboard" replace />} />
          <Route element={<ProtectedRoute allowedRoles={['RECRUITER']}><RecruiterLayout /></ProtectedRoute>}>
            <Route path="/recruiter/dashboard" element={<RecruiterDashboard />} />
            <Route path="/recruiter/jobs" element={<RecruiterJobs />} />
            <Route path="/recruiter/jobs/new" element={<CreateJob />} />
            <Route path="/recruiter/jobs/create" element={<CreateJob />} />
            <Route path="/recruiter/jobs/:jobId/edit" element={<CreateJob />} />
            <Route path="/recruiter/jobs/:jobId/applications" element={<RecruiterApplications />} />
            <Route path="/recruiter/applicants" element={<RecruiterApplications />} />
            <Route path="/recruiter/applications" element={<RecruiterApplications />} />
            <Route path="/recruiter/applications/:applicationId" element={<AtsDetailView />} />
            <Route path="/recruiter/interviews" element={<RecruiterInterviews />} />
            <Route path="/recruiter/assessments" element={<RecruiterAssessments />} />
            <Route path="/recruiter/assessments/new" element={<AssessmentBuilder />} />
            <Route path="/recruiter/assessments/:templateId/edit" element={<AssessmentBuilder />} />
            <Route path="/recruiter/assessments/:templateId/preview" element={<AssessmentPreview />} />
            <Route path="/recruiter/assessments/:templateId/monitor" element={<AssessmentMonitor />} />
            <Route path="/recruiter/candidates" element={<RecruiterApplications />} />
            <Route path="/recruiter/talent-search" element={<Placeholder title="Talent Search" />} />
            <Route path="/recruiter/messages" element={<Placeholder title="Messages" />} />
            <Route path="/recruiter/analytics" element={<Placeholder title="Analytics" />} />
            <Route path="/recruiter/company" element={<Placeholder title="Company Profile" />} />
            <Route path="/recruiter/billing" element={<Placeholder title="Billing & Plans" />} />
            <Route path="/recruiter/notifications" element={<NotificationsPage />} />
            <Route path="/recruiter/settings" element={<Placeholder title="Settings" />} />
          </Route>

          {/* Admin Routes — UI shell until dedicated admin APIs are available */}
          <Route path="/admin" element={<Navigate to="/admin/dashboard" replace />} />
          <Route element={<ProtectedRoute allowedRoles={['ADMIN']}><AdminLayout /></ProtectedRoute>}>
            <Route path="/admin/dashboard" element={<AdminDashboard />} />
            <Route path="/admin/users" element={<Placeholder title="Admin Users" />} />
            <Route path="/admin/candidates" element={<Placeholder title="Admin Candidates" />} />
            <Route path="/admin/recruiters" element={<Placeholder title="Admin Recruiters" />} />
            <Route path="/admin/jobs" element={<Placeholder title="Admin Jobs" />} />
            <Route path="/admin/applications" element={<Placeholder title="Admin Applications" />} />
            <Route path="/admin/interviews" element={<Placeholder title="Admin Interviews" />} />
            <Route path="/admin/reports" element={<Placeholder title="Admin Reports" />} />
            <Route path="/admin/settings" element={<Placeholder title="Admin Settings" />} />
            <Route path="/admin/notifications" element={<NotificationsPage />} />
          </Route>

          {/* Fallback */}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </ToastProvider>
  );
};

export default App;
