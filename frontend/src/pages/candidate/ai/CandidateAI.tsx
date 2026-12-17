import React, { useState, useEffect } from 'react';
import { Sparkles, Brain, Code, Target, LineChart, ShieldAlert } from 'lucide-react';
import { aiService } from '../../../api/aiService';
import { candidateService } from '../../../api/candidateService';
import { resumeService } from '../../../api/resumeService';
import AtsSelfCheck from './AtsSelfCheck';

/** candidate-service's missing-section names, as the action each one asks for. */
const ACTION_LABELS: Record<string, string> = {
  'Basic profile (Headline/Summary)': 'Add a headline and profile summary',
  Skills: 'Add your skills',
  Education: 'Add your education',
  Experience: 'Add your work experience',
  Projects: 'Add your projects',
  'Links (LinkedIn/GitHub/Portfolio)': 'Add your LinkedIn, GitHub, or portfolio link',
  Resume: 'Upload your resume',
};
const actionFor = (section: string) => ACTION_LABELS[section] ?? `Add your ${section.toLowerCase()}`;

const CandidateAI: React.FC = () => {
  const [analysis, setAnalysis] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [aiJobId, setAiJobId] = useState<string | null>(null);

  useEffect(() => {
    fetchInsights();
  }, []);

  const fetchInsights = async () => {
    try {
      const [completeness, insightsJob, resumes] = await Promise.all([
        candidateService.getCompleteness().catch(() => null),
        aiService.getInsights().catch(() => null),
        resumeService.getMyResumes().catch(() => null),
      ]);
      // candidate-service doesn't check resume-service yet and always lists "Resume" as missing;
      // drop that item when the candidate has in fact uploaded one.
      const compRes = completeness && resumes && resumes.length > 0
        ? { ...completeness, missingFields: completeness.missingFields.filter((f) => f !== 'Resume') }
        : completeness;

      // Without a profile score there is nothing real to show here — fall through to the empty
      // state rather than rendering a blank score gauge.
      if (!compRes) {
        setAnalysis(null);
      } else if (insightsJob?.jobId) {
        setAiJobId(insightsJob.jobId);
        if (insightsJob.status === 'COMPLETED') {
          setAnalysis({ ...compRes, ai: insightsJob.result });
        } else {
          setAnalysis({ ...compRes, aiPending: true });
        }
      } else {
        setAnalysis({ ...compRes });
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!aiJobId || analysis?.ai) return;
    const timer = setInterval(async () => {
      try {
        const status = await aiService.getJobStatus(aiJobId);
        if (status.status === 'COMPLETED') {
          setAnalysis((prev: any) => ({ ...prev, ai: status.result, aiPending: false }));
          clearInterval(timer);
        } else if (status.status === 'FAILED') {
          setAnalysis((prev: any) => ({ ...prev, aiPending: false, aiError: status.error }));
          clearInterval(timer);
        }
      } catch {
        clearInterval(timer);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [aiJobId, analysis?.ai]);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center gap-3 mb-2">
        <div className="w-10 h-10 rounded-xl bg-gradient-primary text-white flex items-center justify-center shadow-primary-glow">
          <Sparkles size={20} />
        </div>
        <div>
          <h1 className="text-2xl font-bold">AI Profile Insights</h1>
          <p className="text-muted">Powered by SnapHire AI</p>
        </div>
      </div>

      <AtsSelfCheck />

      {loading ? (
        <div className="space-y-4">
          <div className="skeleton h-32 rounded-xl"></div>
          <div className="grid grid-cols-2 gap-4">
            <div className="skeleton h-48 rounded-xl"></div>
            <div className="skeleton h-48 rounded-xl"></div>
          </div>
        </div>
      ) : analysis ? (
        <div className="space-y-6">
          {/* Main Score */}
          <div className="card bg-gradient-dark text-white border-0 p-8">
            <div className="row-stack-md gap-8">
              <div className="relative w-32 h-32 flex items-center justify-center flex-shrink-0">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                  <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="rgba(255,255,255,0.1)" strokeWidth="3" />
                  <path d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831" fill="none" stroke="var(--primary-400)" strokeWidth="3" strokeDasharray={`${analysis.score}, 100`} />
                </svg>
                <div className="absolute flex flex-col items-center">
                  <span className="text-3xl font-black text-white leading-none">{analysis.score}</span>
                  <span className="uppercase font-bold text-primary-200 mt-1 tracking-wider" style={{ fontSize: '0.625rem' }}>Score</span>
                </div>
              </div>

              <div>
                <h2 className="text-xl font-bold mb-2 text-white">Profile Strength</h2>
                <p className="text-secondary-300 text-sm leading-relaxed mb-4">
                  This score shows how complete your SnapHire profile is: your headline and summary, skills, education, experience, projects, and links.
                </p>
                {/* Only when something is actually missing — candidate-service never counts the
                    resume section yet, so the score can sit below 100 with nothing left to add. */}
                {analysis.missingFields && analysis.missingFields.length > 0 && (
                  <div className="bg-white/10 rounded-lg p-3 text-sm">
                    <span className="font-semibold text-primary-200">Recommendation:</span> Add the missing sections below to complete your profile.
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="grid-cols-2-collapse grid gap-6">
            {/* Missing Fields */}
            {analysis.missingFields && analysis.missingFields.length > 0 && (
              <div className="card p-6">
                <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                  <ShieldAlert size={18} className="text-warning-500" /> Action Items
                </h3>
                <ul className="space-y-3">
                  {analysis.missingFields.map((field: string) => (
                    <li key={field} className="flex items-center gap-3 p-3 bg-warning-50 border border-warning-100 rounded-lg text-sm font-medium text-warning-700">
                      <div className="w-1.5 h-1.5 rounded-full bg-warning-500 flex-shrink-0"></div>
                      {actionFor(field)}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* AI Capability Explainers */}
            <div className="card p-6 border-primary-200 bg-primary-50/50">
              <h3 className="font-bold text-lg mb-4 text-primary-900 flex items-center gap-2">
                <Brain size={18} className="text-primary-600" /> How your resume is analyzed
              </h3>
              <div className="space-y-4">
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white shadow-sm flex items-center justify-center text-primary-600 shrink-0"><Code size={14}/></div>
                  <div>
                    <h4 className="font-bold text-sm text-primary-900">Skill Detection</h4>
                    <p className="text-xs text-secondary-600 mt-1 leading-relaxed">When you upload a resume, we read its text and pick out the skills, degrees, experience, and projects it mentions, using a curated list of technologies and qualifications that includes common abbreviations (such as &ldquo;JS&rdquo; for JavaScript).</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white shadow-sm flex items-center justify-center text-primary-600 shrink-0"><Target size={14}/></div>
                  <div>
                    <h4 className="font-bold text-sm text-primary-900">Semantic Matching</h4>
                    <p className="text-xs text-secondary-600 mt-1 leading-relaxed">Skills are matched exactly. On top of that, a small AI model compares the overall meaning of your resume with the job description, so the same kind of work described in different words still counts. This makes up 10 of the 100 points.</p>
                  </div>
                </div>
                <div className="flex gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white shadow-sm flex items-center justify-center text-primary-600 shrink-0"><LineChart size={14}/></div>
                  <div>
                    <h4 className="font-bold text-sm text-primary-900">Transparent Scoring</h4>
                    <p className="text-xs text-secondary-600 mt-1 leading-relaxed">Your match score adds up seven clear parts, such as required skills, experience, and education. Every point traces back to something in your resume or the job posting, so the same resume and job always get the same score.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="empty-state card">
          <Brain className="empty-state-icon text-primary-300" />
          <div className="empty-state-title">No insights yet</div>
          <div className="empty-state-text">Complete your profile and upload a resume to see your profile strength and personalized recommendations.</div>
        </div>
      )}
    </div>
  );
};

export default CandidateAI;
