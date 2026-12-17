import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';

const Unauthorized: React.FC = () => {
  return (
    <div className="flex justify-center items-center" style={{ minHeight: '70vh' }}>
      <div className="card text-center max-w-md w-full p-8">
        <div className="empty-state-icon" style={{ color: 'var(--danger-500)', margin: '0 auto 1rem' }}>
          <ShieldAlert size={40} />
        </div>
        <h1 className="text-2xl font-bold mb-2">Access denied</h1>
        <p className="text-muted mb-6">
          You don't have permission to view this page. Make sure you're logged into an account with the correct role.
        </p>
        <Link to="/" className="btn btn-primary">Return home</Link>
      </div>
    </div>
  );
};

export default Unauthorized;
