import React, { useState } from 'react';
import { Check, X } from 'lucide-react';

interface JobFiltersProps {
  onFilterChange: (filters: any) => void;
  className?: string;
}

const EMPLOYMENT_TYPES = [
  { value: 'FULL_TIME', label: 'Full Time' },
  { value: 'PART_TIME', label: 'Part Time' },
  { value: 'CONTRACT', label: 'Contract' },
  { value: 'INTERNSHIP', label: 'Internship' },
];

const WORK_MODES = [
  { value: 'REMOTE', label: 'Remote' },
  { value: 'HYBRID', label: 'Hybrid' },
  { value: 'ONSITE', label: 'On-site' },
];

/**
 * Every control here maps to a real, backend-supported search parameter
 * (JobSearchRequest: keyword/location/skills/employmentType/workMode) — an earlier version also
 * rendered an "Experience Level" checkbox group and a salary range slider that looked interactive
 * but fed nothing into the actual search (the backend has no matching parameter, and the slider's
 * handles weren't even draggable). Removed rather than left as decoration that quietly does
 * nothing when clicked.
 */
const JobFilters: React.FC<JobFiltersProps> = ({ onFilterChange, className = '' }) => {
  const [location, setLocation] = useState('');
  const [selectedTypes, setSelectedTypes] = useState<string[]>([]);
  const [selectedModes, setSelectedModes] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState('');
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);

  const toggle = (list: string[], setList: (v: string[]) => void, value: string) => {
    setList(list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);
  };

  const addSkill = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const skill = skillInput.trim();
    if (skill && !selectedSkills.includes(skill)) setSelectedSkills([...selectedSkills, skill]);
    setSkillInput('');
  };

  const removeSkill = (skill: string) => setSelectedSkills(selectedSkills.filter((s) => s !== skill));

  const applyFilters = () => {
    onFilterChange({
      location: location.trim() || undefined,
      employmentType: selectedTypes.length ? selectedTypes.join(',') : undefined,
      workMode: selectedModes.length ? selectedModes.join(',') : undefined,
      skills: selectedSkills.length ? selectedSkills : undefined,
    });
  };

  const clearFilters = () => {
    setLocation(''); setSelectedTypes([]); setSelectedModes([]); setSelectedSkills([]); setSkillInput('');
    onFilterChange({});
  };

  const renderCheckbox = (label: string, checked: boolean, onChange: () => void) => (
    <label key={label} className="filter-option">
      <input type="checkbox" checked={checked} onChange={onChange} />
      <span className={checked ? 'font-semibold' : ''}>{label}</span>
    </label>
  );

  return (
    <div className={className}>
      <div className="space-y-6">
        <div>
          <h4 className="filter-section-title">Location</h4>
          <input
            type="text"
            placeholder="City, state, or Remote"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="form-input"
          />
        </div>

        <div>
          <h4 className="filter-section-title">Job Type</h4>
          {EMPLOYMENT_TYPES.map((t) => renderCheckbox(t.label, selectedTypes.includes(t.value), () => toggle(selectedTypes, setSelectedTypes, t.value)))}
        </div>

        <div>
          <h4 className="filter-section-title">Work Mode</h4>
          {WORK_MODES.map((m) => renderCheckbox(m.label, selectedModes.includes(m.value), () => toggle(selectedModes, setSelectedModes, m.value)))}
        </div>

        <div>
          <h4 className="filter-section-title">Skills</h4>
          <input
            type="text"
            placeholder="Type a skill and press Enter"
            value={skillInput}
            onChange={(e) => setSkillInput(e.target.value)}
            onKeyDown={addSkill}
            className="form-input mb-3"
          />
          {selectedSkills.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {selectedSkills.map((skill) => (
                <span key={skill} className="filter-skill-chip">
                  {skill}
                  <button type="button" onClick={() => removeSkill(skill)} aria-label={`Remove ${skill}`}><X size={12} /></button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={applyFilters} className="btn btn-primary flex-1"><Check size={14} /> Apply</button>
          <button type="button" onClick={clearFilters} className="btn btn-outline">Clear</button>
        </div>
      </div>
    </div>
  );
};

export default JobFilters;
