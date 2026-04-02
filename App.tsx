
import React, { useState, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged, User } from 'firebase/auth';
import AdminDashboard from './pages/AdminDashboard';
import ScreenDisplay from './pages/ScreenDisplay';
import { EmergencyStatus } from './types';
import { subscribeToGlobalConfig } from './services/dataService';
import { auth } from './firebase';

const App: React.FC = () => {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [emergency, setEmergency] = useState(EmergencyStatus.NONE);

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setIsAuthReady(true);
    });

    const unsubscribeConfig = subscribeToGlobalConfig((config) => {
      setEmergency(config.emergency);
    });

    return () => {
      unsubscribeAuth();
      unsubscribeConfig();
    };
  }, []);

  if (!isAuthReady) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-900 text-white font-black uppercase tracking-[0.3em] text-xs">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          Initializing Display Pro...
        </div>
      </div>
    );
  }

  return (
    <HashRouter>
      <Routes>
        <Route path="/admin/*" element={<AdminDashboard user={user} />} />
        <Route path="/screen/:screenId" element={<ScreenDisplay emergency={emergency} />} />
        <Route path="/" element={<Navigate to="/admin" replace />} />
      </Routes>
    </HashRouter>
  );
};

export default App;
