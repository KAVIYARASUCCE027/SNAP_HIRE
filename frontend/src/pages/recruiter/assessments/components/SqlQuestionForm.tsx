import React from 'react';
import { Lock } from 'lucide-react';
import type { SqlProblemRequest } from '../../../../api/assessmentService';

interface Props {
  value: SqlProblemRequest;
  onChange: (v: SqlProblemRequest) => void;
}

/** No connection to any real database here — schema/seed/reference-query are plain text the
 * execution engine (Phase 9, not yet built) will use to provision an isolated, disposable
 * database per attempt. Nothing on this form touches the application's own database. */
const SqlQuestionForm: React.FC<Props> = ({ value, onChange }) => {
  const set = <K extends keyof SqlProblemRequest>(key: K, v: SqlProblemRequest[K]) => onChange({ ...value, [key]: v });

  return (
    <div className="space-y-4 border-t border-light pt-4">
      <div className="form-group">
        <label className="form-label">Problem Statement</label>
        <textarea className="form-textarea" rows={4} value={value.problemStatement} onChange={e => set('problemStatement', e.target.value)} />
      </div>
      <div className="form-group">
        <label className="form-label">Schema Definition (DDL)</label>
        <textarea className="form-textarea" style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }} rows={5}
                  value={value.schemaScript} onChange={e => set('schemaScript', e.target.value)}
                  placeholder="CREATE TABLE employees (id INT, name TEXT, salary NUMERIC, department_id INT);" />
      </div>
      <div className="form-group">
        <label className="form-label">Seed Data</label>
        <textarea className="form-textarea" style={{ fontFamily: 'monospace', fontSize: '0.8125rem' }} rows={5}
                  value={value.seedDataScript} onChange={e => set('seedDataScript', e.target.value)}
                  placeholder="INSERT INTO employees VALUES (1, 'Asha', 95000, 2), (2, 'Ravi', 82000, 1);" />
      </div>
      <div className="form-group">
        <label className="form-label flex items-center gap-1.5"><Lock size={12} /> Reference Query (recruiter-only — never shown to candidates)</label>
        <textarea className="form-textarea" style={{ fontFamily: 'monospace', fontSize: '0.8125rem', borderColor: 'var(--warning-300)' }} rows={4}
                  value={value.expectedResultQuery} onChange={e => set('expectedResultQuery', e.target.value)}
                  placeholder="SELECT name, salary FROM employees ORDER BY salary DESC LIMIT 3;" />
      </div>
      <label className="form-checkbox-wrapper">
        <input type="checkbox" className="form-checkbox" checked={!!value.resultOrderMatters} onChange={e => set('resultOrderMatters', e.target.checked)} />
        <div className="text-sm font-medium">Row order matters (e.g. the query must ORDER BY correctly, not just return the right rows)</div>
      </label>
      <div className="form-group">
        <label className="form-label">Query Timeout (ms)</label>
        <input type="number" className="form-input" style={{ maxWidth: '10rem' }} value={value.timeLimitMs} onChange={e => set('timeLimitMs', Number(e.target.value))} />
      </div>
    </div>
  );
};

export default SqlQuestionForm;
