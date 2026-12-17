import React, { useEffect, useState } from 'react';
import { Mail, MapPin, Briefcase, Edit2, ShieldCheck, Check } from 'lucide-react';
import useAuthStore from '../../../store/authStore';
import { candidateService } from '../../../api/candidateService';
import type { CandidateProfile as CandidateProfileType } from '../../../api/candidateService';
import { userService } from '../../../api/userService';
import { useToast } from '../../../contexts/ToastContext';
import { getErrorMessage } from '../../../api/client';

const CandidateProfile: React.FC = () => {
  const { user, updateUser } = useAuthStore();
  const { success, error } = useToast();

  const [profile, setProfile] = useState<CandidateProfileType | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    location: '',
    headline: '',
    summary: '',
  });

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    // Name and location live in user-service (the account identity recruiters see);
    // headline and summary live in candidate-service. Either may be absent.
    const identity = await userService.getMe().catch(() => null);

    try {
      const data = await candidateService.getProfile();
      setProfile(data);
      setFormData({
        firstName: identity?.firstName || data.firstName || user?.firstName || '',
        lastName: identity?.lastName || data.lastName || user?.lastName || '',
        location: identity?.location || data.location || '',
        headline: data.headline || '',
        summary: data.summary || '',
      });
    } catch {
      setFormData({
        firstName: identity?.firstName || user?.firstName || '',
        lastName: identity?.lastName || user?.lastName || '',
        location: identity?.location || '',
        headline: '',
        summary: '',
      });
    } finally {
      if (identity?.firstName || identity?.lastName) {
        updateUser({ firstName: identity.firstName, lastName: identity.lastName });
      }
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const payload: CandidateProfileType = {
        ...(profile || {
          skills: [],
          education: [],
          experience: [],
        }),
        firstName: formData.firstName,
        lastName: formData.lastName,
        location: formData.location,
        headline: formData.headline,
        summary: formData.summary,
        skills: profile?.skills || [],
        education: profile?.education || [],
        experience: profile?.experience || [],
      };

      const saved = profile?.id
        ? await candidateService.updateProfile(payload)
        : await candidateService.createProfile(payload);

      // candidate-service does not store the person's name, so mirror it into user-service,
      // which is where the recruiter applicant list reads identity from.
      await userService.saveIdentityQuietly({
        firstName: formData.firstName,
        lastName: formData.lastName,
        location: formData.location,
        email: user?.email,
      });

      setProfile(saved);
      updateUser({ firstName: formData.firstName, lastName: formData.lastName });
      setEditing(false);
      success('Profile updated successfully.');
    } catch (err) {
      error(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="skeleton h-10 w-48" />
        <div className="skeleton skeleton-card" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex justify-between items-start gap-4">
        <div>
          <h1 className="text-2xl font-bold">My Profile</h1>
          <p className="text-muted">Keep your candidate profile up to date for better matches.</p>
        </div>
        {!editing ? (
          <button className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
            <Edit2 size={14} /> Edit
          </button>
        ) : (
          <div className="flex gap-2">
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </button>
            <button className="btn btn-primary btn-sm" onClick={handleSave} disabled={saving}>
              {saving ? <span className="spinner spinner-sm spinner-white" /> : <Check size={14} />}
              Save
            </button>
          </div>
        )}
      </div>

      <div className="card p-6 space-y-5">
        <div className="flex items-center gap-4">
          <div className="avatar avatar-lg">
            {(formData.firstName || user?.email || 'C').charAt(0).toUpperCase()}
          </div>
          <div>
            <h2 className="text-xl font-bold">
              {formData.firstName || formData.lastName
                ? `${formData.firstName} ${formData.lastName}`.trim()
                : user?.email}
            </h2>
            <p className="text-muted text-sm flex items-center gap-1.5">
              <Mail size={14} /> {user?.email}
            </p>
            <p className="text-xs text-primary-600 font-semibold mt-1 flex items-center gap-1">
              <ShieldCheck size={12} /> {user?.role}
            </p>
          </div>
        </div>

        {editing ? (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="form-group mb-0">
                <label className="form-label" htmlFor="firstName">First name</label>
                <input id="firstName" name="firstName" className="form-input" value={formData.firstName} onChange={handleChange} />
              </div>
              <div className="form-group mb-0">
                <label className="form-label" htmlFor="lastName">Last name</label>
                <input id="lastName" name="lastName" className="form-input" value={formData.lastName} onChange={handleChange} />
              </div>
            </div>
            <div className="form-group mb-0">
              <label className="form-label" htmlFor="headline">Headline</label>
              <input id="headline" name="headline" className="form-input" value={formData.headline} onChange={handleChange} placeholder="e.g. Senior Software Engineer" />
            </div>
            <div className="form-group mb-0">
              <label className="form-label" htmlFor="location">Location</label>
              <input id="location" name="location" className="form-input" value={formData.location} onChange={handleChange} placeholder="City, Country" />
            </div>
            <div className="form-group mb-0">
              <label className="form-label" htmlFor="summary">Summary</label>
              <textarea id="summary" name="summary" className="form-textarea" rows={4} value={formData.summary} onChange={handleChange} />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm">
              <Briefcase size={16} className="text-primary-600" />
              <span>{formData.headline || 'Add a professional headline'}</span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <MapPin size={16} className="text-primary-600" />
              <span>{formData.location || 'Add your location'}</span>
            </div>
            <p className="text-sm text-secondary-600 leading-relaxed">
              {formData.summary || 'Tell employers about your experience and goals.'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default CandidateProfile;
