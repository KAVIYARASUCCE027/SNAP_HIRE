import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Briefcase, Plus, MoreVertical, Edit, Trash2, Eye, MapPin, Users, Zap, Radio, Pause, Archive as ArchiveIcon } from 'lucide-react';
import { jobService } from '../../../api/jobService';
import { useToast } from '../../../contexts/ToastContext';
import ConfirmDialog from '../../../components/ui/ConfirmDialog';
import { formatDate, formatEmploymentType } from '../../../utils/format';

type PendingAction = { type: 'publish' | 'pause' | 'close' | 'archive'; id: string } | null;

const RecruiterJobs: React.FC = () => {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  const navigate = useNavigate();
  const { error, success, warning } = useToast();

  useEffect(() => {
    fetchJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const fetchJobs = async () => {
    setLoading(true);
    try {
      const res = await jobService.getMyJobs(page, 10);
      const data = res as any;
      setJobs(data.content || []);
      setTotalPages(data.totalPages || 1);
    } catch (err) {
      console.error(err);
      error('Failed to load job postings.');
    } finally {
      setLoading(false);
    }
  };

  /* Directly publish a job and trigger the WebSocket broadcast */
  const handlePublish = async (id: string) => {
    setBusyId(id);
    try {
      await jobService.publish(id);
      success('⚡ Job published and broadcast live to all connected candidates!');
      fetchJobs();
    } catch (err: any) {
      error(err?.response?.data?.message || 'Failed to publish job.');
    } finally {
      setBusyId(null);
    }
  };

  /*
   * The backend's job lifecycle is a strict one-way state machine, not free-form:
   *   DRAFT/PAUSED --publish--> PUBLISHED --pause--> PAUSED
   *   PUBLISHED/PAUSED --close--> CLOSED --archive--> ARCHIVED
   * Each action below only ever fires for a status the backend actually accepts for it,
   * so these calls can't 400 the way the previous single "Archive/Publish" toggle could
   * (it called publish() on CLOSED jobs, which the backend always rejected).
   */
  const runAction = async (type: 'publish' | 'pause' | 'close' | 'archive', id: string) => {
    setBusyId(id);
    setOpenDropdown(null);
    try {
      if (type === 'publish') { await jobService.publish(id); success('Job published successfully.'); }
      else if (type === 'pause') { await jobService.pause(id); success('Job paused.'); }
      else if (type === 'close') { await jobService.close(id); success('Job closed to new applications.'); }
      else { await jobService.archive(id); success('Job archived.'); }
      fetchJobs();
    } catch (err: any) {
      error(err?.response?.data?.message || 'Failed to update job status.');
    } finally {
      setBusyId(null);
      setPendingAction(null);
    }
  };

  const handleDelete = (_id: string) => {
    warning('Permanent deletion isn’t available yet. Close and archive a job to remove it from active listings instead.', 'Not available');
    setOpenDropdown(null);
  };

  const CONFIRM_COPY: Record<NonNullable<PendingAction>['type'], { title: string; message: string; confirmLabel: string; tone?: 'danger' }> = {
    publish: { title: 'Publish this job?', message: 'It will immediately appear live in the candidate portal via WebSocket.', confirmLabel: 'Publish' },
    pause: { title: 'Pause this job?', message: 'It will stop accepting new applications until you publish it again.', confirmLabel: 'Pause' },
    close: { title: 'Close this job?', message: 'It will no longer accept applications. You can archive it afterward.', confirmLabel: 'Close job', tone: 'danger' },
    archive: { title: 'Archive this job?', message: 'It will be removed from all active listings and history views.', confirmLabel: 'Archive', tone: 'danger' },
  };

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="row-stack-sm justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Job Postings</h1>
          <p className="text-muted">Manage your active and archived job listings.</p>
          <div className="recruiter-jobs-live-note">
            <Radio size={12} />
            <span className="recruiter-jobs-live-dot" />
            Jobs published from here are broadcast live to candidates via WebSocket
          </div>
        </div>
        <button onClick={() => navigate('/recruiter/jobs/create')} className="btn btn-success">
          <Plus size={18} /> Post New Job
        </button>
      </div>

      <div className="card p-0 overflow-visible">
        {loading ? (
          <div className="p-6 space-y-4">
            {[1, 2, 3].map((i) => <div key={i} className="skeleton h-24 rounded-xl"></div>)}
          </div>
        ) : jobs.length > 0 ? (
          <div>
            <div className="overflow-x-auto">
              <table className="table w-full">
                <thead>
                  <tr>
                    <th>Job Role</th>
                    <th>Status</th>
                    <th>Applicants</th>
                    <th>Posted Date</th>
                    <th className="text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map(job => (
                    <tr key={job.id} className="hover:bg-muted transition-colors">
                      <td>
                        <div>
                          <Link to={`/jobs/${job.id}`} className="font-bold text-primary-900 hover:text-primary mb-1 block">
                            {job.title}
                          </Link>
                          <div className="flex items-center gap-3 text-xs text-secondary-500 font-medium">
                            <span className="flex items-center gap-1"><MapPin size={12} /> {job.location}</span>
                            <span className="flex items-center gap-1"><Briefcase size={12} /> {formatEmploymentType(job.employmentType)}</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${job.status === 'PUBLISHED' ? 'badge-success' : job.status === 'DRAFT' ? 'badge-warning' : 'badge-secondary'}`}>
                          {job.status}
                        </span>
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5 font-semibold text-secondary-900">
                          <Users size={14} className="text-primary-600" />
                          {job.applicationCount || 0}
                        </div>
                      </td>
                      <td className="text-secondary-600 text-sm">
                        {formatDate(job.createdAt)}
                      </td>
                      <td className="text-right">
                        <div className="flex items-center justify-end gap-2">
                          {/* Prominent Publish button for DRAFT / PAUSED jobs */}
                          {(job.status === 'DRAFT' || job.status === 'PAUSED') && (
                            <button
                              onClick={() => handlePublish(job.id)}
                              disabled={busyId === job.id}
                              className="job-publish-live-btn"
                              title="Publish & broadcast live to all candidates"
                            >
                              {busyId === job.id ? (
                                <><span className="spinner spinner-sm spinner-white" /> Live...</>
                              ) : (
                                <><Zap size={12} fill="currentColor" /> Publish Live</>
                              )}
                            </button>
                          )}

                          <div className="dropdown">
                            <button
                              className="btn btn-ghost btn-sm btn-icon"
                              onClick={() => setOpenDropdown(openDropdown === job.id ? null : job.id)}
                            >
                              <MoreVertical size={16} />
                            </button>

                            {openDropdown === job.id && (
                              <>
                                <div className="fixed inset-0 z-40" onClick={() => setOpenDropdown(null)}></div>
                                <div className="dropdown-menu text-left">
                                  <Link to={`/jobs/${job.id}`} className="dropdown-item">
                                    <Eye size={14} /> View Live
                                  </Link>
                                  <Link to={`/recruiter/jobs/${job.id}/edit`} className="dropdown-item">
                                    <Edit size={14} /> Edit
                                  </Link>
                                  <div className="dropdown-divider"></div>

                                  {(job.status === 'DRAFT' || job.status === 'PAUSED') && (
                                    <button onClick={() => setPendingAction({ type: 'publish', id: job.id })} className="dropdown-item">
                                      <Zap size={14} /> Publish
                                    </button>
                                  )}
                                  {job.status === 'PUBLISHED' && (
                                    <button onClick={() => setPendingAction({ type: 'pause', id: job.id })} className="dropdown-item">
                                      <Pause size={14} /> Pause
                                    </button>
                                  )}
                                  {(job.status === 'PUBLISHED' || job.status === 'PAUSED') && (
                                    <button onClick={() => setPendingAction({ type: 'close', id: job.id })} className="dropdown-item">
                                      <Briefcase size={14} /> Close
                                    </button>
                                  )}
                                  {job.status === 'CLOSED' && (
                                    <button onClick={() => setPendingAction({ type: 'archive', id: job.id })} className="dropdown-item">
                                      <ArchiveIcon size={14} /> Archive
                                    </button>
                                  )}

                                  <div className="dropdown-divider"></div>
                                  <button onClick={() => handleDelete(job.id)} className="dropdown-item dropdown-item-danger">
                                    <Trash2 size={14} /> Delete
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalPages > 1 && (
              <div className="p-4 border-t border-light flex justify-center">
                <div className="pagination mt-0">
                  <button className="pagination-btn" disabled={page === 0} onClick={() => setPage(page - 1)}>Prev</button>
                  <span className="px-4 text-sm font-medium text-secondary-500 flex items-center">Page {page + 1} of {totalPages}</span>
                  <button className="pagination-btn" disabled={page === totalPages - 1} onClick={() => setPage(page + 1)}>Next</button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="empty-state p-12">
            <Briefcase className="empty-state-icon" />
            <div className="empty-state-title">No jobs posted yet</div>
            <div className="empty-state-text">Create your first job listing to start attracting top talent.</div>
            <button onClick={() => navigate('/recruiter/jobs/create')} className="btn btn-success mt-2">Post a Job</button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction ? CONFIRM_COPY[pendingAction.type].title : ''}
        message={pendingAction ? CONFIRM_COPY[pendingAction.type].message : ''}
        confirmLabel={pendingAction ? CONFIRM_COPY[pendingAction.type].confirmLabel : 'Confirm'}
        tone={pendingAction ? CONFIRM_COPY[pendingAction.type].tone : 'default'}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => pendingAction && runAction(pendingAction.type, pendingAction.id)}
      />
    </div>
  );
};

export default RecruiterJobs;
