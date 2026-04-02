
import React, { useState, useEffect } from 'react';
import { 
  LayoutDashboard, 
  ShieldAlert, 
  Monitor, 
  Bell, 
  Calendar, 
  Users, 
  Settings,
  AlertTriangle,
  Layout,
  LogOut,
  Plus,
  ExternalLink,
  Search,
  MoreVertical,
  LogIn,
  ShieldCheck,
  StopCircle,
  PlayCircle,
  Archive,
  Trash2,
  CheckCircle2,
  X,
  Play
} from 'lucide-react';
import { 
  signInWithPopup, 
  GoogleAuthProvider, 
  signOut, 
  User,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword
} from 'firebase/auth';
import { auth, storage } from '../firebase';
import { ref, uploadBytes, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { 
  getScreens, 
  updateEmergency, 
  addScreen, 
  updateScreenStatus, 
  deleteScreen,
  getGlobalConfig,
  updateGlobalConfig,
  updateScreenSchedule,
  updateScreenTheme,
  getScreenSchedule,
  updateGroupSchedule,
  getAttendanceStats,
  getEvents,
  addEvent,
  deleteEvent,
  getMasterSchedules,
  deleteMasterSchedule,
  getMasterScheduleItems,
  updateScreenGroup,
  updateMasterScheduleItem,
  updateScreenScheduleItem
} from '../services/dataService';
import { ScreenData, EmergencyStatus, ScreenTheme, GlobalConfig, ScheduleItem, AttendanceStats, SchoolEvent } from '../types';
import * as XLSX from 'xlsx';
import { Upload, Edit2, Save } from 'lucide-react';

interface AdminDashboardProps {
  user: User | null;
}

const AdminDashboard: React.FC<AdminDashboardProps> = ({ user }) => {
  const [screens, setScreens] = useState<ScreenData[]>([]);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEmailLogin, setShowEmailLogin] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [globalConfig, setGlobalConfig] = useState<GlobalConfig | null>(null);
  const [isUploadingAudio, setIsUploadingAudio] = useState(false);
  const [audioUploadProgress, setAudioUploadProgress] = useState(0);
  const [attendance, setAttendance] = useState<AttendanceStats | null>(null);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [masterSchedules, setMasterSchedules] = useState<{id: string, group: string, itemCount: number, updatedAt: string}[]>([]);
  const [uploadStats, setUploadStats] = useState<{sheets: number, totalItems: number, screensUpdated: number} | null>(null);
  
  // Registration Modal State
  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [newScreenName, setNewScreenName] = useState('');
  const [newScreenGroup, setNewScreenGroup] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  
  // Confirmation Modal State
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
    confirmText?: string;
    type?: 'danger' | 'info';
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  // Schedules State
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [currentSchedule, setCurrentSchedule] = useState<ScheduleItem[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isLoadingSchedule, setIsLoadingSchedule] = useState(false);
  const [editingItem, setEditingItem] = useState<{idx: number, data: ScheduleItem} | null>(null);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        
        let totalSheets = wb.SheetNames.length;
        let totalItems = 0;
        let totalScreensUpdated = 0;

        // Process each sheet (each sheet = one grade/group)
        for (const sheetName of wb.SheetNames) {
          const ws = wb.Sheets[sheetName];
          const data = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][];
          
          const grade = data[0]?.[0] || sheetName;
          const timeHeaders = data[3]?.slice(1) || []; 
          
          const schedule: ScheduleItem[] = [];
          const days = ['Su', 'Mo', 'Tu', 'We', 'Th'];
          const dayStartRows = [4, 8, 12, 16, 20]; 
          
          dayStartRows.forEach((startRow, dayIdx) => {
            const dayName = days[dayIdx];
            const subjectRow = data[startRow];
            const teacherRow = data[startRow + 3]; 
            
            if (!subjectRow) return;
            
            timeHeaders.forEach((timeRange, colIdx) => {
              const subject = subjectRow[colIdx + 1];
              const teacher = teacherRow ? teacherRow[colIdx + 1] : '';
              
              if (subject) {
                schedule.push({
                  id: `${dayName}-${colIdx}`,
                  time: timeRange || `Period ${colIdx + 1}`,
                  activity: subject,
                  duration: '45 min',
                  type: 'class',
                  day: dayName,
                  teacher: teacher,
                  period: (colIdx + 1).toString()
                });
              }
            });
          });
          
          if (schedule.length > 0) {
            const result = await updateGroupSchedule(grade, schedule);
            if (result.success) {
              totalItems += result.itemCount;
              totalScreensUpdated += result.screensUpdated;
            }
          }
        }
        
        setUploadStats({
          sheets: totalSheets,
          totalItems,
          screensUpdated: totalScreensUpdated
        });

        const [screensData, masterData] = await Promise.all([getScreens(), getMasterSchedules()]);
        setScreens(screensData);
        setMasterSchedules(masterData);
      } catch (err) {
        console.error('Error parsing Excel:', err);
        alert('Failed to parse Excel file. Please check the format.');
      } finally {
        setIsUploading(false);
      }
    };
    reader.readAsBinaryString(file);
  };

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      const [screensData, config, attendanceData, eventsData, masterSchedulesData] = await Promise.all([
        getScreens(),
        getGlobalConfig(),
        getAttendanceStats(),
        getEvents(),
        getMasterSchedules()
      ]);
      setScreens(screensData);
      setGlobalConfig(config);
      setAttendance(attendanceData);
      setEvents(eventsData);
      setMasterSchedules(masterSchedulesData);
      setLoading(false);
    };
    load();
  }, [user]);

  useEffect(() => {
    if (selectedScreenId) {
      const loadSchedule = async () => {
        setIsLoadingSchedule(true);
        setCurrentSchedule([]); // Clear previous schedule
        setSelectedGroupId(null); // Clear group selection if screen is selected
        try {
          const schedule = await getScreenSchedule(selectedScreenId);
          setCurrentSchedule(schedule);
        } catch (error) {
          console.error("Error loading screen schedule:", error);
        } finally {
          setIsLoadingSchedule(false);
        }
      };
      loadSchedule();
    }
  }, [selectedScreenId]);

  useEffect(() => {
    if (selectedGroupId) {
      const loadSchedule = async () => {
        setIsLoadingSchedule(true);
        setCurrentSchedule([]); // Clear previous schedule
        setSelectedScreenId(null); // Clear screen selection if group is selected
        try {
          const schedule = await getMasterScheduleItems(selectedGroupId);
          setCurrentSchedule(schedule);
        } catch (error) {
          console.error("Error loading master schedule:", error);
        } finally {
          setIsLoadingSchedule(false);
        }
      };
      loadSchedule();
    }
  }, [selectedGroupId]);

  const handleGoogleLogin = async () => {
    const provider = new GoogleAuthProvider();
    setAuthError(null);
    try {
      await signInWithPopup(auth, provider);
    } catch (error: any) {
      console.error("Login failed:", error);
      setAuthError(error.message || "Google login failed");
    }
  };

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error: any) {
      console.error("Email login failed:", error);
      setAuthError(error.message || "Invalid email or password");
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const handleEmergency = async (status: EmergencyStatus) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Emergency Alert',
      message: `Activate ${status} for ALL screens?`,
      confirmText: 'Activate Now',
      type: 'danger',
      onConfirm: async () => {
        await updateEmergency(status);
        alert(`Emergency Mode: ${status} activated!`);
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const handleDeleteMasterSchedule = async (groupId: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Schedule',
      message: `Are you sure you want to delete the schedule for group "${groupId}"? This will remove it from the database.`,
      confirmText: 'Delete',
      type: 'danger',
      onConfirm: async () => {
        const result = await deleteMasterSchedule(groupId);
        if (result.success) {
          const data = await getMasterSchedules();
          setMasterSchedules(data);
        }
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const handleDeleteScreenFromSchedules = async (screenId: string, screenName: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Delete Screen',
      message: `Are you sure you want to delete screen "${screenName}"? This will remove it from the system permanently.`,
      confirmText: 'Delete Permanently',
      type: 'danger',
      onConfirm: async () => {
        const result = await deleteScreen(screenId);
        if (result.success) {
          const data = await getScreens();
          setScreens(data);
        }
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const handleDisconnectScreen = async (screenId: string, screenName: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Disconnect Screen',
      message: `Disconnect "${screenName}" from this group?`,
      confirmText: 'Disconnect',
      type: 'info',
      onConfirm: async () => {
        const res = await updateScreenGroup(screenId, 'Unassigned');
        if (res.success) {
          const data = await getScreens();
          setScreens(data);
        }
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const handleConnectScreenToGroup = async (screenId: string, groupId: string) => {
    if (!screenId || !groupId) return;
    const res = await updateScreenGroup(screenId, groupId);
    if (res.success) {
      const data = await getScreens();
      setScreens(data);
      alert(`Screen connected to ${groupId} successfully!`);
    }
  };

  const handleRegisterScreen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newScreenName || !newScreenGroup) return;
    
    setIsRegistering(true);
    try {
      await addScreen({
        name: newScreenName,
        group: newScreenGroup,
        lastSync: new Date().toISOString(),
        status: 'online',
        theme: 'modern' as ScreenTheme,
        currentContent: 'Welcome'
      });
      
      // Refresh screens
      const data = await getScreens();
      setScreens(data);
      
      // Reset and close
      setNewScreenName('');
      setNewScreenGroup('');
      setIsRegisterModalOpen(false);
      alert('Screen registered successfully!');
    } catch (error) {
      console.error("Registration failed:", error);
      alert('Failed to register screen. Check console for details.');
    } finally {
      setIsRegistering(false);
    }
  };

  const launchScreen = (id: string) => {
    const baseUrl = window.location.href.split('#')[0];
    const url = `${baseUrl}#/screen/${id}`;
    window.open(url, '_blank', 'width=1280,height=720,menubar=no,status=no,titlebar=no');
  };

  const handleUpdateStatus = async (id: string, status: ScreenData['status']) => {
    const res = await updateScreenStatus(id, status);
    if (res.success) {
      const data = await getScreens();
      setScreens(data);
    }
  };

  const handleSaveEditedItem = async () => {
    if (!editingItem) return;
    
    const { data } = editingItem;
    let success = false;

    if (selectedGroupId) {
      const res = await updateMasterScheduleItem(selectedGroupId, data.id || '', data);
      success = res.success;
    } else if (selectedScreenId) {
      const res = await updateScreenScheduleItem(selectedScreenId, data.id || '', data);
      success = res.success;
    }

    if (success) {
      // Refresh current schedule
      if (selectedGroupId) {
        const schedule = await getMasterScheduleItems(selectedGroupId);
        setCurrentSchedule(schedule);
      } else if (selectedScreenId) {
        const schedule = await getScreenSchedule(selectedScreenId);
        setCurrentSchedule(schedule);
      }
      setEditingItem(null);
      alert('Schedule item updated successfully!');
    } else {
      alert('Failed to update schedule item.');
    }
  };

  const handleDelete = async (id: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Permanent Deletion',
      message: 'Are you sure you want to PERMANENTLY delete this screen? This cannot be undone.',
      confirmText: 'Delete Permanently',
      type: 'danger',
      onConfirm: async () => {
        const res = await deleteScreen(id);
        if (res.success) {
          const data = await getScreens();
          setScreens(data);
        }
        setConfirmDialog(prev => ({ ...prev, isOpen: false }));
      }
    });
  };

  const filteredScreens = screens.filter(s => 
    s.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    s.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (!user) {
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-slate-950 p-6">
        <div className="max-w-md w-full bg-white rounded-[3rem] p-12 shadow-2xl text-center border border-white/10 relative overflow-hidden">
          <div className="absolute top-0 left-0 w-full h-2 bg-blue-600"></div>
          <div className="w-20 h-20 bg-blue-50 text-blue-600 rounded-3xl flex items-center justify-center mx-auto mb-8">
            <ShieldCheck size={40} />
          </div>
          <h1 className="text-3xl font-black text-slate-900 mb-4 tracking-tighter uppercase">Admin Access</h1>
          <p className="text-slate-500 font-medium mb-8 leading-relaxed">
            Please sign in with your authorized school account to manage the Display Pro network.
          </p>

          {authError && (
            <div className="mb-6 p-4 bg-red-50 text-red-600 rounded-2xl text-xs font-bold uppercase tracking-wider border border-red-100">
              {authError}
            </div>
          )}

          {!showEmailLogin ? (
            <div className="space-y-4">
              <button 
                onClick={handleGoogleLogin}
                className="w-full bg-slate-900 text-white py-5 rounded-2xl font-black text-xs uppercase tracking-[0.2em] flex items-center justify-center gap-3 hover:bg-blue-600 transition shadow-xl shadow-slate-200"
              >
                <LogIn size={20} /> Sign in with Google
              </button>
              <button 
                onClick={() => setShowEmailLogin(true)}
                className="w-full bg-white text-slate-600 border-2 border-slate-100 py-5 rounded-2xl font-black text-xs uppercase tracking-[0.2em] flex items-center justify-center gap-3 hover:border-blue-200 hover:text-blue-600 transition"
              >
                Sign in with Email
              </button>
            </div>
          ) : (
            <form onSubmit={handleEmailLogin} className="space-y-4 text-left">
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Email Address</label>
                <input 
                  type="email" 
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500 transition font-medium"
                  placeholder="admin@school.edu"
                />
              </div>
              <div>
                <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Password</label>
                <input 
                  type="password" 
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500 transition font-medium"
                  placeholder="••••••••"
                />
              </div>
              <button 
                type="submit"
                className="w-full bg-blue-600 text-white py-5 rounded-2xl font-black text-xs uppercase tracking-[0.2em] flex items-center justify-center gap-3 hover:bg-blue-700 transition shadow-xl shadow-blue-100"
              >
                Authenticate
              </button>
              <button 
                type="button"
                onClick={() => setShowEmailLogin(false)}
                className="w-full text-slate-400 font-black text-[10px] uppercase tracking-widest hover:text-slate-600 transition pt-2"
              >
                ← Back to Google Sign-in
              </button>
            </form>
          )}

          <p className="mt-8 text-[10px] text-slate-400 font-black uppercase tracking-widest opacity-40">
            Secure Terminal • v4.2.0
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-gray-100 overflow-hidden font-sans text-slate-900">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 text-white flex flex-col hidden md:flex shrink-0 border-r border-slate-800">
        <div className="p-6">
          <h1 className="text-xl font-bold flex items-center gap-2">
            <Monitor className="text-blue-400" /> Display <span className="text-[10px] bg-blue-600 px-1.5 py-0.5 rounded uppercase tracking-tighter">Pro</span>
          </h1>
        </div>
        <nav className="flex-1 px-4 space-y-2 mt-4">
          <NavItem icon={<LayoutDashboard size={20} />} label="Dashboard" active={activeTab === 'dashboard'} onClick={() => setActiveTab('dashboard')} />
          <NavItem icon={<Monitor size={20} />} label="Screens" active={activeTab === 'screens'} onClick={() => setActiveTab('screens')} />
          <NavItem icon={<Calendar size={20} />} label="Schedules" active={activeTab === 'schedules'} onClick={() => setActiveTab('schedules')} />
          <NavItem icon={<ShieldAlert size={20} />} label="Exam Mode" active={activeTab === 'exam'} onClick={() => setActiveTab('exam')} />
          <NavItem icon={<AlertTriangle size={20} />} label="Emergency Hub" active={activeTab === 'emergency'} onClick={() => setActiveTab('emergency')} />
          <NavItem icon={<Layout size={20} />} label="Themes" active={activeTab === 'themes'} onClick={() => setActiveTab('themes')} />
          <NavItem icon={<Settings size={20} />} label="Settings" active={activeTab === 'settings'} onClick={() => setActiveTab('settings')} />
          <div className="h-px bg-slate-800 my-4 mx-2"></div>
          <NavItem icon={<Bell size={20} />} label="Bells & Prayer" active={activeTab === 'bells'} onClick={() => setActiveTab('bells')} />
          <NavItem icon={<Users size={20} />} label="Attendance" active={activeTab === 'attendance'} onClick={() => setActiveTab('attendance')} />
          <NavItem icon={<Calendar size={20} />} label="Events" active={activeTab === 'events'} onClick={() => setActiveTab('events')} />
        </nav>
        <div className="p-6 border-t border-slate-800">
          <div className="flex items-center gap-3 mb-4 px-2">
            {user.photoURL ? (
              <img 
                src={user.photoURL} 
                alt="Avatar" 
                className="w-8 h-8 rounded-full border border-slate-700" 
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-8 h-8 rounded-full border border-slate-700 bg-slate-700 flex items-center justify-center text-[10px] font-bold text-white">
                {user.displayName?.charAt(0) || 'U'}
              </div>
            )}
            <div className="overflow-hidden">
              <p className="text-[10px] font-black text-white truncate uppercase tracking-tight">{user.displayName}</p>
              <p className="text-[8px] text-slate-500 truncate">{user.email}</p>
            </div>
          </div>
          <button 
            onClick={handleLogout}
            className="flex items-center gap-2 text-slate-400 hover:text-white transition w-full px-2 py-2 text-sm font-medium"
          >
            <LogOut size={18} /> Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        <header className="bg-white shadow-sm h-20 flex items-center justify-between px-8 sticky top-0 z-10 border-b border-gray-100">
          <div className="flex items-center gap-4">
            <h2 className="text-xl font-black capitalize text-slate-800 tracking-tight">{activeTab}</h2>
            {activeTab === 'screens' && (
              <div className="relative">
                <Search className="absolute left-3 top-2.5 text-gray-400" size={16} />
                <input 
                  type="text" 
                  placeholder="Search screens..." 
                  className="pl-10 pr-4 py-2 bg-gray-100 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-64 border-none shadow-inner"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            )}
          </div>
          <div className="flex items-center gap-6">
            <div className="flex flex-col items-end">
               <span className="flex items-center gap-1.5 text-[10px] font-black text-green-600 bg-green-50 px-3 py-1 rounded-full border border-green-100 uppercase tracking-widest">
                <div className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse"></div> Network Stable
              </span>
            </div>
            <button 
              onClick={() => setIsRegisterModalOpen(true)}
              className="bg-blue-600 text-white px-5 py-2.5 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-blue-700 transition shadow-lg shadow-blue-100 flex items-center gap-2"
            >
              <Plus size={18} /> Register Unit
            </button>
          </div>
        </header>

        <div className="p-8 max-w-7xl mx-auto">
          {activeTab === 'dashboard' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              <StatCard label="Total Nodes" value={screens.length} color="blue" />
              <StatCard label="Online Now" value={screens.filter(s => s.status === 'online').length} color="green" />
              <StatCard label="Stopped/Archived" value={screens.filter(s => s.status === 'stopped' || s.status === 'archived').length} color="red" />
              <StatCard label="Maintenance" value={screens.filter(s => s.status === 'offline').length} color="yellow" />
              
              <div className="md:col-span-2 lg:col-span-3 bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                <h3 className="font-black text-slate-800 mb-6 uppercase tracking-widest text-xs opacity-60">Network Distribution</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {screens.slice(0, 6).map(screen => (
                    <div key={screen.id} className="p-5 bg-gray-50 rounded-2xl border border-gray-100 hover:border-blue-200 hover:shadow-md transition-all group">
                      <div className="flex justify-between items-start mb-3">
                        <div className={`w-3 h-3 rounded-full ${
                          screen.status === 'online' ? 'bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.4)]' : 
                          screen.status === 'stopped' ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.4)]' :
                          screen.status === 'archived' ? 'bg-slate-400 shadow-[0_0_10px_rgba(148,163,184,0.4)]' :
                          'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.4)]'
                        }`}></div>
                        <button className="text-gray-300 hover:text-slate-600"><MoreVertical size={16} /></button>
                      </div>
                      <p className="font-black text-slate-800 text-sm tracking-tight">{screen.name}</p>
                      <p className="text-[9px] text-gray-400 uppercase tracking-widest font-black mt-1">{screen.id}</p>
                    </div>
                  ))}
                </div>
                <button 
                  onClick={() => setActiveTab('screens')}
                  className="mt-8 text-blue-600 text-xs font-black uppercase tracking-widest hover:text-blue-700 transition"
                >
                  View all 100+ screens →
                </button>
              </div>

              <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                <h3 className="font-black mb-6 text-red-600 flex items-center gap-2 uppercase tracking-widest text-xs">
                  <AlertTriangle size={18} /> Emergency Panic
                </h3>
                <div className="space-y-3">
                  <EmergencyBtn color="bg-red-600" label="LOCKDOWN" onClick={() => handleEmergency(EmergencyStatus.LOCKDOWN)} />
                  <EmergencyBtn color="bg-orange-500" label="EVACUATION" onClick={() => handleEmergency(EmergencyStatus.EVACUATION)} />
                  <EmergencyBtn color="bg-blue-600" label="SHELTER" onClick={() => handleEmergency(EmergencyStatus.SHELTER)} />
                  <EmergencyBtn color="bg-emerald-600" label="ALL CLEAR" onClick={() => handleEmergency(EmergencyStatus.CLEAR)} />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'screens' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-8">
              {filteredScreens.map(screen => (
                <div key={screen.id} className="bg-white p-6 rounded-[2rem] shadow-sm border border-gray-100 hover:shadow-2xl hover:translate-y-[-6px] transition-all group relative overflow-hidden">
                  <div className="flex justify-between items-start mb-6">
                    <div className={`p-3 rounded-2xl ${
                      screen.status === 'online' ? 'bg-green-50 text-green-600' : 
                      screen.status === 'stopped' ? 'bg-amber-50 text-amber-600' :
                      screen.status === 'archived' ? 'bg-slate-100 text-slate-500' :
                      'bg-red-50 text-red-600'
                    }`}>
                      <Monitor size={28} />
                    </div>
                    <div className="text-right">
                      <span className={`text-[10px] font-black uppercase px-3 py-1 rounded-full ${
                        screen.status === 'online' ? 'bg-green-100 text-green-700 shadow-sm' : 
                        screen.status === 'stopped' ? 'bg-amber-100 text-amber-700 shadow-sm' :
                        screen.status === 'archived' ? 'bg-slate-200 text-slate-700 shadow-sm' :
                        'bg-red-100 text-red-700 shadow-sm'
                      }`}>
                        {screen.status}
                      </span>
                    </div>
                  </div>
                  <h4 className="font-black text-xl text-slate-800 truncate mb-1">{screen.name}</h4>
                  <p className="text-[10px] text-gray-400 font-mono mb-8 uppercase tracking-[0.2em]">{screen.id}</p>
                  
                  <div className="flex items-center justify-between text-[11px] text-gray-500 mb-8 border-t border-gray-50 pt-5">
                    <span className="flex items-center gap-1.5 font-bold"><Users size={14} className="text-blue-500"/> {screen.group}</span>
                    <span className="flex items-center gap-1.5 font-black text-slate-700">{screen.battery}% Power</span>
                  </div>

                  <div className="flex gap-2 mb-4">
                    <button 
                      onClick={() => launchScreen(screen.id)}
                      className="flex-1 bg-slate-900 text-white py-3 rounded-xl font-black text-[10px] tracking-widest uppercase flex items-center justify-center gap-2 hover:bg-blue-600 transition shadow-lg shadow-slate-100"
                    >
                      <ExternalLink size={14} /> Launch
                    </button>
                    <button 
                      onClick={() => handleUpdateStatus(screen.id, screen.status === 'stopped' ? 'online' : 'stopped')}
                      className={`p-3 rounded-xl border transition-all ${screen.status === 'stopped' ? 'bg-emerald-50 text-emerald-600 border-emerald-100 hover:bg-emerald-100' : 'bg-slate-50 text-slate-600 border-slate-100 hover:bg-slate-100'}`}
                      title={screen.status === 'stopped' ? 'Start Screen' : 'Stop Screen'}
                    >
                      {screen.status === 'stopped' ? <PlayCircle size={18} /> : <StopCircle size={18} />}
                    </button>
                  </div>

                  <div className="flex gap-2 border-t border-gray-50 pt-4">
                    <button 
                      onClick={() => handleUpdateStatus(screen.id, screen.status === 'archived' ? 'online' : 'archived')}
                      className={`flex-1 py-2.5 rounded-xl font-black text-[9px] uppercase tracking-widest flex items-center justify-center gap-1.5 transition ${screen.status === 'archived' ? 'bg-blue-50 text-blue-600' : 'bg-slate-50 text-slate-400 hover:bg-slate-100'}`}
                    >
                      <Archive size={14} /> {screen.status === 'archived' ? 'Unarchive' : 'Archive'}
                    </button>
                    <button 
                      onClick={() => handleDelete(screen.id)}
                      className="flex-1 py-2.5 bg-rose-50 text-rose-400 rounded-xl font-black text-[9px] uppercase tracking-widest flex items-center justify-center gap-1.5 hover:bg-rose-100 hover:text-rose-600 transition"
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'emergency' && (
            <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-gray-100">
              <h3 className="text-2xl font-black mb-8 text-red-600 flex items-center gap-3 uppercase tracking-tight">
                <AlertTriangle size={32} /> Emergency Panic Center
              </h3>
              <p className="text-slate-500 font-medium mb-10 max-w-2xl">
                Immediate broadcast of emergency protocols across the entire display network. This action will override all screen content.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <EmergencyBtn color="bg-red-600" label="LOCKDOWN" onClick={() => handleEmergency(EmergencyStatus.LOCKDOWN)} />
                <EmergencyBtn color="bg-orange-500" label="EVACUATION" onClick={() => handleEmergency(EmergencyStatus.EVACUATION)} />
                <EmergencyBtn color="bg-blue-600" label="SHELTER" onClick={() => handleEmergency(EmergencyStatus.SHELTER)} />
                <EmergencyBtn color="bg-emerald-600" label="ALL CLEAR" onClick={() => handleEmergency(EmergencyStatus.CLEAR)} />
              </div>
            </div>
          )}

          {activeTab === 'schedules' && (
            <div className="space-y-8">
              <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                <div className="flex justify-between items-center mb-8">
                  <div className="flex items-center gap-4">
                    <h3 className="text-xl font-black text-slate-800 uppercase tracking-tight">Schedule Management</h3>
                    <label className={`flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-600 rounded-xl font-black text-[10px] uppercase tracking-widest cursor-pointer hover:bg-blue-100 transition ${isUploading ? 'opacity-50 pointer-events-none' : ''}`}>
                      <Upload size={14} />
                      {isUploading ? 'Uploading...' : 'Upload Excel Schedule'}
                      <input type="file" accept=".xlsx, .xls, .csv" className="hidden" onChange={handleExcelUpload} />
                    </label>
                  </div>
                  <select 
                    className="px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold text-sm focus:outline-none"
                    onChange={(e) => setSelectedScreenId(e.target.value)}
                    value={selectedScreenId || ''}
                  >
                    <option value="">Select a Screen to View</option>
                    {screens.map(s => <option key={s.id} value={s.id}>{s.name} ({s.group})</option>)}
                  </select>
                </div>

                {uploadStats && (
                  <div className="mb-8 p-6 bg-blue-50 border border-blue-100 rounded-2xl flex items-center gap-6 animate-in fade-in slide-in-from-top-4">
                    <div className="p-3 bg-blue-600 text-white rounded-xl">
                      <CheckCircle2 size={24} />
                    </div>
                    <div>
                      <h4 className="font-black text-blue-900 text-sm uppercase tracking-tight">Upload Successful</h4>
                      <p className="text-blue-700 text-xs font-medium mt-1">
                        Processed <span className="font-black">{uploadStats.sheets}</span> sheets, 
                        uploaded <span className="font-black">{uploadStats.totalItems}</span> schedule items, 
                        and updated <span className="font-black">{uploadStats.screensUpdated}</span> connected screens.
                      </p>
                    </div>
                    <button 
                      onClick={() => setUploadStats(null)}
                      className="ml-auto text-blue-400 hover:text-blue-600 transition"
                    >
                      <X size={20} />
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {masterSchedules.map(ms => {
                    const connectedScreens = screens.filter(s => s.group === ms.group);
                    const isConnected = connectedScreens.length > 0;
                    
                    return (
                      <div key={ms.id} className="p-6 bg-slate-50 rounded-2xl border border-slate-100 hover:border-blue-200 transition group relative">
                        <button 
                          onClick={() => handleDeleteMasterSchedule(ms.group)}
                          className="absolute top-4 right-4 p-2 text-slate-300 hover:text-rose-500 transition opacity-0 group-hover:opacity-100"
                          title="Delete Schedule"
                        >
                          <Trash2 size={16} />
                        </button>
                        
                        <div className="flex justify-between items-start mb-4 pr-8">
                          <div>
                            <h4 className="font-black text-slate-800 text-lg tracking-tight">{ms.group}</h4>
                            <p className="text-[10px] text-slate-400 font-black uppercase tracking-widest mt-1">
                              {ms.itemCount} Items • Updated {new Date(ms.updatedAt).toLocaleDateString()}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-2">
                            <div className={`px-3 py-1 rounded-full text-[9px] font-black uppercase tracking-widest ${isConnected ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'}`}>
                              {isConnected ? 'Connected' : 'To Connect'}
                            </div>
                            <button 
                              onClick={() => setSelectedGroupId(ms.group)}
                              className="text-[9px] font-black text-blue-600 uppercase tracking-widest hover:underline"
                            >
                              View Schedule
                            </button>
                          </div>
                        </div>
                        
                        <div className="space-y-3 mb-6">
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Connected Screens</p>
                          {connectedScreens.length > 0 ? (
                            <div className="space-y-2">
                              {connectedScreens.map(s => (
                                <div key={s.id} className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-slate-100 group/screen">
                                  <div className="flex items-center gap-2">
                                    <div className="w-2 h-2 bg-green-500 rounded-full"></div>
                                    <span className="text-[11px] font-bold text-slate-700">{s.name}</span>
                                  </div>
                                  <button 
                                    onClick={() => {
                                      console.log('Disconnecting screen:', s.id, s.name);
                                      handleDisconnectScreen(s.id, s.name);
                                    }}
                                    className="text-slate-300 hover:text-rose-500 p-1 transition-all"
                                    title="Disconnect Screen"
                                  >
                                    <X size={14} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-[10px] text-slate-400 italic">No screens assigned</p>
                          )}
                        </div>

                        <div className="space-y-2">
                          <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Connect New Screen</p>
                          <select 
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-xl text-[10px] font-bold text-slate-600 focus:outline-none focus:border-blue-500"
                            onChange={(e) => handleConnectScreenToGroup(e.target.value, ms.group)}
                            value=""
                          >
                            <option value="">Select Screen to Connect...</option>
                            {screens.filter(s => s.group !== ms.group).map(s => (
                              <option key={s.id} value={s.id}>{s.name} ({s.group || 'No Group'})</option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                  
                  {masterSchedules.length === 0 && (
                    <div className="col-span-full py-20 text-center">
                      <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mx-auto mb-4 text-slate-300">
                        <Calendar size={32} />
                      </div>
                      <p className="text-slate-400 font-black text-xs uppercase tracking-widest">No schedules uploaded yet</p>
                      <p className="text-slate-300 text-[10px] mt-2">Upload an Excel file to get started</p>
                    </div>
                  )}
                </div>
              </div>

              {(selectedScreenId || selectedGroupId) && (
                <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100 animate-in fade-in slide-in-from-bottom-4">
                  <div className="flex justify-between items-center mb-6">
                    <h3 className="text-xl font-black text-slate-800 uppercase tracking-tight">
                      Preview: {selectedScreenId ? screens.find(s => s.id === selectedScreenId)?.name : `Master Schedule for ${selectedGroupId}`}
                    </h3>
                    <button onClick={() => { setSelectedScreenId(null); setSelectedGroupId(null); }} className="text-slate-400 hover:text-slate-600">
                      <X size={20} />
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-100">
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Day</th>
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Period</th>
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Time</th>
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Subject</th>
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Teacher</th>
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Room</th>
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Type</th>
                          <th className="py-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {isLoadingSchedule ? (
                          <tr>
                            <td colSpan={8} className="py-12 text-center">
                              <div className="flex flex-col items-center gap-3">
                                <div className="w-6 h-6 border-2 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                                <p className="text-slate-400 font-black text-[10px] uppercase tracking-widest">Loading Schedule...</p>
                              </div>
                            </td>
                          </tr>
                        ) : currentSchedule.length > 0 ? [...currentSchedule].sort((a, b) => {
                          const days = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
                          const dayA = days.indexOf(a.day || '');
                          const dayB = days.indexOf(b.day || '');
                          if (dayA !== dayB) return dayA - dayB;
                          if (a.period && b.period) return parseInt(a.period) - parseInt(b.period);
                          return a.time.localeCompare(b.time);
                        }).map((item, idx) => (
                          <tr key={idx} className="border-b border-slate-50 hover:bg-slate-50 transition">
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <select 
                                  className="bg-white border border-slate-200 rounded px-2 py-1 text-xs font-bold"
                                  value={editingItem.data.day}
                                  onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, day: e.target.value } })}
                                >
                                  {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => <option key={d} value={d}>{d}</option>)}
                                </select>
                              ) : (
                                <span className="font-black text-slate-800 text-xs">{item.day}</span>
                              )}
                            </td>
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <input 
                                  type="text"
                                  className="w-16 bg-white border border-slate-200 rounded px-2 py-1 text-xs font-bold"
                                  value={editingItem.data.period || ''}
                                  onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, period: e.target.value } })}
                                />
                              ) : (
                                <span className="font-bold text-slate-500 text-xs">{item.period || '-'}</span>
                              )}
                            </td>
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <input 
                                  type="text"
                                  className="w-24 bg-white border border-slate-200 rounded px-2 py-1 text-xs font-medium"
                                  value={editingItem.data.time}
                                  onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, time: e.target.value } })}
                                />
                              ) : (
                                <span className="font-medium text-slate-500 text-xs">{item.time}</span>
                              )}
                            </td>
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <input 
                                  type="text"
                                  className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs font-black text-blue-600 uppercase"
                                  value={editingItem.data.activity}
                                  onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, activity: e.target.value } })}
                                />
                              ) : (
                                <span className="px-3 py-1 bg-blue-50 text-blue-600 rounded-lg font-black text-[10px] uppercase tracking-tight">
                                  {item.activity}
                                </span>
                              )}
                            </td>
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <input 
                                  type="text"
                                  className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs font-bold"
                                  value={editingItem.data.teacher || ''}
                                  onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, teacher: e.target.value } })}
                                />
                              ) : (
                                <span className="font-bold text-slate-600 text-xs">{item.teacher}</span>
                              )}
                            </td>
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <input 
                                  type="text"
                                  className="w-full bg-white border border-slate-200 rounded px-2 py-1 text-xs font-bold"
                                  value={editingItem.data.room || ''}
                                  onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, room: e.target.value } })}
                                />
                              ) : (
                                <span className="font-bold text-slate-600 text-xs">{item.room || '-'}</span>
                              )}
                            </td>
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <select 
                                  className="bg-white border border-slate-200 rounded px-2 py-1 text-xs font-bold"
                                  value={editingItem.data.type}
                                  onChange={(e) => setEditingItem({ ...editingItem, data: { ...editingItem.data, type: e.target.value as any } })}
                                >
                                  <option value="class">Class</option>
                                  <option value="break">Break</option>
                                  <option value="event">Event</option>
                                </select>
                              ) : (
                                <span className="font-bold text-slate-400 text-[10px] uppercase">{item.type}</span>
                              )}
                            </td>
                            <td className="py-4">
                              {editingItem?.idx === idx ? (
                                <div className="flex items-center gap-2">
                                  <button 
                                    onClick={handleSaveEditedItem}
                                    className="p-1.5 bg-green-500 text-white rounded-lg hover:bg-green-600 transition"
                                    title="Save"
                                  >
                                    <Save size={14} />
                                  </button>
                                  <button 
                                    onClick={() => setEditingItem(null)}
                                    className="p-1.5 bg-slate-200 text-slate-600 rounded-lg hover:bg-slate-300 transition"
                                    title="Cancel"
                                  >
                                    <X size={14} />
                                  </button>
                                </div>
                              ) : (
                                <button 
                                  onClick={() => setEditingItem({ idx, data: { ...item } })}
                                  className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition"
                                  title="Edit Item"
                                >
                                  <Edit2 size={14} />
                                </button>
                              )}
                            </td>
                          </tr>
                        )) : (
                          <tr>
                            <td colSpan={8} className="py-12 text-center text-slate-400 font-medium text-sm italic">
                              No schedule items found
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'exam' && (
            <div className="space-y-8">
              <div className="bg-slate-900 text-white p-10 rounded-[3rem] shadow-2xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-blue-600/20 rounded-full blur-3xl -mr-32 -mt-32"></div>
                <div className="relative z-10">
                  <h3 className="text-3xl font-black mb-4 uppercase tracking-tighter">Exam Mode Terminal</h3>
                  <p className="text-slate-400 font-medium mb-8 max-w-xl">
                    Activate global exam mode to override all displays with exam-specific content, countdowns, and silence protocols.
                  </p>
                  <button 
                    onClick={() => handleEmergency(EmergencyStatus.SHELTER)} // Using SHELTER as a proxy for exam mode for now
                    className="bg-blue-600 text-white px-8 py-4 rounded-2xl font-black text-sm uppercase tracking-widest hover:bg-blue-700 transition shadow-xl shadow-blue-900/40"
                  >
                    Activate Global Exam Mode
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                  <h4 className="font-black text-slate-800 mb-6 uppercase tracking-widest text-xs opacity-60">Exam Countdown</h4>
                  <div className="space-y-4">
                    <input type="text" placeholder="Exam Title (e.g. Midterms)" className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500" />
                    <input type="date" className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500" />
                    <button className="w-full bg-slate-900 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-blue-600 transition shadow-lg">Update Countdown</button>
                  </div>
                </div>
                <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                  <h4 className="font-black text-slate-800 mb-6 uppercase tracking-widest text-xs opacity-60">Exam Rules</h4>
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl">
                      <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                      <span className="text-sm font-bold text-slate-700">No Mobile Phones</span>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl">
                      <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                      <span className="text-sm font-bold text-slate-700">Absolute Silence</span>
                    </div>
                    <div className="flex items-center gap-3 p-3 bg-slate-50 rounded-xl">
                      <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
                      <span className="text-sm font-bold text-slate-700">ID Cards Required</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'themes' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {['minimal', 'modern', 'exam', 'assembly', 'dark'].map(theme => (
                <div key={theme} className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100 hover:border-blue-300 transition-all group">
                  <div className={`h-40 rounded-2xl mb-6 flex items-center justify-center ${
                    theme === 'dark' ? 'bg-slate-900' : 
                    theme === 'modern' ? 'bg-blue-600' : 
                    theme === 'exam' ? 'bg-rose-600' : 
                    'bg-slate-100'
                  }`}>
                    <Monitor size={48} className={theme === 'dark' || theme === 'modern' || theme === 'exam' ? 'text-white' : 'text-slate-400'} />
                  </div>
                  <h4 className="font-black text-xl text-slate-800 uppercase tracking-tight mb-2 capitalize">{theme}</h4>
                  <p className="text-sm text-slate-400 font-medium mb-6">A clean and professional {theme} layout for your displays.</p>
                  <button className="w-full py-3 bg-slate-50 text-slate-600 rounded-xl font-black text-[10px] uppercase tracking-widest border border-slate-100 group-hover:bg-blue-600 group-hover:text-white group-hover:border-blue-600 transition">
                    Apply to All Screens
                  </button>
                </div>
              ))}
            </div>
          )}

          {activeTab === 'bells' && (
            <div className="space-y-8">
              <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                <h3 className="text-xl font-black mb-6 uppercase tracking-tight">Bell Schedule</h3>
                <div className="space-y-4">
                  {globalConfig?.bellSchedule.map((bell, idx) => (
                    <div key={idx} className="flex items-center justify-between p-5 bg-slate-50 rounded-2xl border border-slate-100">
                      <div className="flex items-center gap-4">
                        <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${bell.active ? 'bg-blue-600 text-white' : 'bg-slate-200 text-slate-400'}`}>
                          <Bell size={24} />
                        </div>
                        <div>
                          <p className="font-black text-slate-800 text-sm">{bell.label}</p>
                          <p className="text-xs text-slate-400">{bell.time}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-4">
                        <button 
                          onClick={async () => {
                            const newSchedule = [...(globalConfig?.bellSchedule || [])];
                            newSchedule[idx] = { ...bell, active: !bell.active };
                            await updateGlobalConfig({ bellSchedule: newSchedule });
                            setGlobalConfig({ ...globalConfig!, bellSchedule: newSchedule });
                          }}
                          className={`w-10 h-6 rounded-full relative transition-colors ${bell.active ? 'bg-blue-600' : 'bg-slate-300'}`}
                        >
                          <div className={`absolute top-1 w-4 h-4 bg-white rounded-full transition-all ${bell.active ? 'right-1' : 'left-1'}`}></div>
                        </button>
                        <button 
                          onClick={async () => {
                            if (confirm('Delete this bell?')) {
                              const newSchedule = globalConfig?.bellSchedule.filter((_, i) => i !== idx) || [];
                              await updateGlobalConfig({ bellSchedule: newSchedule });
                              setGlobalConfig({ ...globalConfig!, bellSchedule: newSchedule });
                            }
                          }}
                          className="text-slate-300 hover:text-rose-500 transition"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  ))}
                  <button 
                    onClick={async () => {
                      const time = prompt('Bell Time (HH:MM):', '08:00');
                      const label = prompt('Bell Label:', 'Period Start');
                      if (time && label) {
                        const newSchedule = [...(globalConfig?.bellSchedule || []), { time, label, active: true }];
                        await updateGlobalConfig({ bellSchedule: newSchedule });
                        setGlobalConfig({ ...globalConfig!, bellSchedule: newSchedule });
                      }
                    }}
                    className="w-full py-4 border-2 border-dashed border-slate-200 rounded-2xl text-slate-400 font-black text-[10px] uppercase tracking-widest hover:border-blue-300 hover:text-blue-500 transition"
                  >
                    + Add New Bell
                  </button>
                </div>
              </div>

              <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                <h3 className="text-xl font-black mb-6 uppercase tracking-tight">Prayer Times</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                  {Object.entries(globalConfig?.prayerTimes || {}).map(([name, time]) => (
                    <div key={name} className="p-5 bg-slate-50 rounded-2xl border border-slate-100 text-center">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">{name}</p>
                      <input 
                        type="time" 
                        value={time}
                        onChange={async (e) => {
                          const newPrayerTimes = { ...(globalConfig?.prayerTimes || {}), [name]: e.target.value };
                          await updateGlobalConfig({ prayerTimes: newPrayerTimes });
                          setGlobalConfig({ ...globalConfig!, prayerTimes: newPrayerTimes });
                        }}
                        className="bg-transparent text-xl font-black text-slate-800 focus:outline-none text-center w-full"
                      />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'attendance' && (
            <div className="space-y-8">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
                <StatCard label="Present" value={attendance?.present || 0} color="green" />
                <StatCard label="Absent" value={attendance?.absent || 0} color="red" />
                <StatCard label="Late" value={attendance?.late || 0} color="yellow" />
                <StatCard label="Total" value={attendance?.total || 0} color="blue" />
              </div>
              <div className="bg-white p-8 rounded-3xl shadow-sm border border-gray-100">
                <h3 className="text-xl font-black mb-6 uppercase tracking-tight">Attendance Trends</h3>
                <div className="h-64 flex items-end gap-2">
                  {[45, 52, 38, 65, 48, 55, 42].map((h, i) => (
                    <div key={i} className="flex-1 bg-blue-100 rounded-t-lg relative group" style={{ height: `${h}%` }}>
                      <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-[10px] px-2 py-1 rounded opacity-0 group-hover:opacity-100 transition">
                        {h}%
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between mt-4 text-[10px] font-black text-slate-400 uppercase tracking-widest">
                  <span>Mon</span><span>Tue</span><span>Wed</span><span>Thu</span><span>Fri</span><span>Sat</span><span>Sun</span>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'events' && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h3 className="text-xl font-black text-slate-800 uppercase tracking-tight">Campus Events</h3>
                <button 
                  onClick={async () => {
                    const title = prompt('Event Title:');
                    if (!title) return;
                    await addEvent({
                      title,
                      date: new Date().toISOString().split('T')[0],
                      location: 'Main Hall',
                      type: 'academic'
                    });
                    const data = await getEvents();
                    setEvents(data);
                  }}
                  className="bg-blue-600 text-white px-4 py-2 rounded-xl font-bold text-xs uppercase tracking-widest hover:bg-blue-700 transition"
                >
                  + Add Event
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {events.map(event => (
                  <div key={event.id} className="bg-white p-6 rounded-3xl shadow-sm border border-gray-100 flex justify-between items-start">
                    <div>
                      <div className="flex items-center gap-2 mb-2">
                        <span className="w-2 h-2 bg-blue-500 rounded-full"></span>
                        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{event.type}</span>
                      </div>
                      <h4 className="font-black text-lg text-slate-800 mb-1">{event.title}</h4>
                      <p className="text-xs text-slate-500 font-medium">{event.date} • {event.location}</p>
                    </div>
                    <button 
                      onClick={async () => {
                        if (confirm('Delete this event?')) {
                          await deleteEvent(event.id);
                          const data = await getEvents();
                          setEvents(data);
                        }
                      }}
                      className="text-rose-400 hover:text-rose-600 p-2"
                    >
                      <Trash2 size={18} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="max-w-3xl bg-white p-10 rounded-[3rem] shadow-sm border border-gray-100">
              <h3 className="text-2xl font-black text-slate-800 mb-8 uppercase tracking-tight">Global Settings</h3>
              
              <div className="space-y-8">
                <section>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">School Identity</h4>
                  <div className="grid grid-cols-2 gap-4">
                    <input type="text" placeholder="School Name" className="px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500" defaultValue="Educare Academy" />
                    <input type="text" placeholder="Slogan" className="px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500" defaultValue="Excellence in Digital Learning" />
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Network Configuration</h4>
                  <div className="flex items-center justify-between p-5 bg-slate-50 rounded-2xl border border-slate-100">
                    <div>
                      <p className="font-black text-slate-800 text-sm">Auto-Sync Interval</p>
                      <p className="text-xs text-slate-400">How often screens refresh their data</p>
                    </div>
                    <select className="bg-white border border-slate-200 px-4 py-2 rounded-xl font-bold text-sm">
                      <option>1 Minute</option>
                      <option>5 Minutes</option>
                      <option>15 Minutes</option>
                    </select>
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Display Features</h4>
                  <div className="space-y-3">
                    <label className="flex items-center justify-between p-5 bg-slate-50 rounded-2xl border border-slate-100 cursor-pointer">
                      <span className="font-black text-slate-800 text-sm">Show Weather Info</span>
                      <input type="checkbox" defaultChecked className="w-6 h-6 rounded-lg text-blue-600 focus:ring-blue-500" />
                    </label>
                    <label className="flex items-center justify-between p-5 bg-slate-50 rounded-2xl border border-slate-100 cursor-pointer">
                      <span className="font-black text-slate-800 text-sm">Enable AI Quotes</span>
                      <input type="checkbox" defaultChecked className="w-6 h-6 rounded-lg text-blue-600 focus:ring-blue-500" />
                    </label>
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Session Countdown</h4>
                  <div className="flex items-center justify-between p-5 bg-slate-50 rounded-2xl border border-slate-100">
                    <div>
                      <p className="font-black text-slate-800 text-sm">Countdown Duration (Minutes)</p>
                      <p className="text-xs text-slate-400">Time to show before a session/period ends</p>
                    </div>
                    <input 
                      type="number" 
                      value={globalConfig?.sessionCountdownMinutes || 5}
                      onChange={(e) => {
                        const val = parseInt(e.target.value);
                        setGlobalConfig({ ...globalConfig!, sessionCountdownMinutes: val });
                      }}
                      className="bg-white border border-slate-200 px-4 py-2 rounded-xl font-bold text-sm w-20"
                    />
                  </div>
                </section>

                <section>
                  <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Bell Sound Configuration</h4>
                  
                  <div className="flex items-center justify-between p-5 bg-slate-50 rounded-2xl border border-slate-100 mb-4">
                    <div>
                      <p className="font-black text-slate-800 text-sm">Bell Duration (Seconds)</p>
                      <p className="text-xs text-slate-400">How long the bell should ring (loops if audio is short)</p>
                    </div>
                    <input 
                      type="number" 
                      min="1"
                      max="60"
                      value={globalConfig?.bellDurationSeconds || 5}
                      onChange={async (e) => {
                        const val = parseInt(e.target.value) || 5;
                        const newConfig = { ...globalConfig!, bellDurationSeconds: val };
                        setGlobalConfig(newConfig);
                        await updateGlobalConfig(newConfig);
                      }}
                      className="bg-white border border-slate-200 px-4 py-2 rounded-xl font-bold text-sm w-20"
                    />
                  </div>

                  <div className="bg-slate-50 rounded-2xl border border-slate-100 p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-black text-slate-800 text-sm">Manage Bell Sounds</p>
                        <p className="text-xs text-slate-400">Upload and select audio files for the session bell</p>
                      </div>
                      <label className={`cursor-pointer bg-blue-600 text-white px-4 py-2 rounded-xl font-bold text-sm transition flex items-center gap-2 ${isUploadingAudio ? 'opacity-50 cursor-not-allowed' : 'hover:bg-blue-700'}`}>
                        {isUploadingAudio ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            Uploading... {Math.round(audioUploadProgress)}%
                          </>
                        ) : (
                          <>
                            <Upload size={16} />
                            Upload Audio
                          </>
                        )}
                        <input 
                          type="file" 
                          accept="audio/*" 
                          className="hidden"
                          disabled={isUploadingAudio}
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            
                            if (file.size > 500 * 1024) {
                              alert('File is too large. Please select an audio file smaller than 500KB.');
                              e.target.value = '';
                              return;
                            }
                            
                            setIsUploadingAudio(true);
                            setAudioUploadProgress(10);
                            
                            try {
                              const reader = new FileReader();
                              
                              const progressInterval = setInterval(() => {
                                setAudioUploadProgress(prev => Math.min(prev + 15, 90));
                              }, 100);

                              reader.onload = async (event) => {
                                clearInterval(progressInterval);
                                try {
                                  const base64Url = event.target?.result as string;
                                  
                                  setAudioUploadProgress(100);
                                  
                                  const newSound = { 
                                    id: Date.now().toString(), 
                                    name: file.name, 
                                    url: base64Url, 
                                    path: 'base64' 
                                  };
                                  
                                  const updatedSounds = [...(globalConfig?.availableBellSounds || []), newSound];
                                  const newUrl = globalConfig?.bellSoundUrl ? globalConfig.bellSoundUrl : base64Url;
                                  
                                  const newConfig = { 
                                    ...globalConfig!, 
                                    availableBellSounds: updatedSounds,
                                    bellSoundUrl: newUrl
                                  };
                                  
                                  setGlobalConfig(newConfig);
                                  await updateGlobalConfig(newConfig);
                                  
                                  setTimeout(() => {
                                    setIsUploadingAudio(false);
                                    setAudioUploadProgress(0);
                                    e.target.value = '';
                                    alert('Audio uploaded and saved successfully!');
                                  }, 500);
                                } catch (err) {
                                  console.error(err);
                                  alert('Failed to save audio.');
                                  setIsUploadingAudio(false);
                                  setAudioUploadProgress(0);
                                  e.target.value = '';
                                }
                              };
                              reader.readAsDataURL(file);
                            } catch (error) {
                              console.error('Error reading audio:', error);
                              alert('Failed to process audio file.');
                              setIsUploadingAudio(false);
                              setAudioUploadProgress(0);
                              e.target.value = '';
                            }
                          }}
                        />
                      </label>
                    </div>

                    {globalConfig?.availableBellSounds && globalConfig.availableBellSounds.length > 0 && (
                      <div className="space-y-2 mt-4">
                        {globalConfig.availableBellSounds.map(sound => (
                          <div key={sound.id} className={`flex items-center justify-between p-3 rounded-xl border ${globalConfig.bellSoundUrl === sound.url ? 'bg-blue-50 border-blue-200' : 'bg-white border-slate-200'}`}>
                            <div className="flex items-center gap-3">
                              <input 
                                type="radio" 
                                name="bellSound" 
                                checked={globalConfig.bellSoundUrl === sound.url}
                                onChange={async () => {
                                  const newConfig = { ...globalConfig!, bellSoundUrl: sound.url };
                                  setGlobalConfig(newConfig);
                                  await updateGlobalConfig(newConfig);
                                }}
                                className="w-4 h-4 text-blue-600 focus:ring-blue-500 cursor-pointer"
                              />
                              <span className="text-sm font-bold text-slate-700 truncate max-w-[200px]">{sound.name}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => {
                                  const audio = new Audio(sound.url);
                                  audio.loop = true;
                                  audio.play().catch(e => console.error("Audio playback failed:", e));
                                  
                                  const duration = globalConfig?.bellDurationSeconds || 5;
                                  setTimeout(() => {
                                    audio.pause();
                                    audio.currentTime = 0;
                                  }, duration * 1000);
                                }}
                                className="p-2 text-blue-600 hover:bg-blue-100 rounded-lg transition"
                                title="Test Sound"
                              >
                                <Play size={16} />
                              </button>
                              <button
                                onClick={async () => {
                                  if (window.confirm('Are you sure you want to delete this sound?')) {
                                    try {
                                      if (sound.path !== 'base64') {
                                        await deleteObject(ref(storage, sound.path)).catch(e => console.warn('Storage delete failed', e));
                                      }
                                      const updatedSounds = globalConfig.availableBellSounds!.filter(s => s.id !== sound.id);
                                      const newUrl = globalConfig.bellSoundUrl === sound.url 
                                        ? (updatedSounds.length > 0 ? updatedSounds[0].url : undefined)
                                        : globalConfig.bellSoundUrl;
                                        
                                      const newConfig = {
                                        ...globalConfig!,
                                        availableBellSounds: updatedSounds,
                                        bellSoundUrl: newUrl
                                      };
                                      setGlobalConfig(newConfig);
                                      await updateGlobalConfig(newConfig);
                                    } catch (error) {
                                      console.error('Error deleting audio:', error);
                                      alert('Failed to delete audio.');
                                    }
                                  }
                                }}
                                className="p-2 text-rose-600 hover:bg-rose-100 rounded-lg transition"
                                title="Delete Sound"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </section>

                <button 
                  onClick={async () => {
                    if (globalConfig) {
                      await updateGlobalConfig(globalConfig);
                      alert('Settings saved successfully!');
                    }
                  }}
                  className="w-full bg-blue-600 text-white py-5 rounded-2xl font-black text-xs uppercase tracking-[0.2em] shadow-xl shadow-blue-100 hover:bg-blue-700 transition"
                >
                  Save All Changes
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Register Modal */}
        {isRegisterModalOpen && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[100] flex items-center justify-center p-6">
            <div className="bg-white rounded-[3rem] p-10 max-w-lg w-full shadow-2xl border border-white/10 relative overflow-hidden">
              <div className="absolute top-0 left-0 w-full h-2 bg-blue-600"></div>
              <h3 className="text-2xl font-black text-slate-900 mb-2 tracking-tight uppercase">Register New Unit</h3>
              <p className="text-slate-500 text-sm font-medium mb-8">Add a new display node to the EduDisplay network.</p>
              
              <form onSubmit={handleRegisterScreen} className="space-y-6">
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Screen Name</label>
                  <input 
                    type="text" 
                    required
                    value={newScreenName}
                    onChange={(e) => setNewScreenName(e.target.value)}
                    className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500 transition font-medium"
                    placeholder="e.g. Main Lobby East"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2 ml-1">Group / Location</label>
                  <input 
                    type="text" 
                    required
                    value={newScreenGroup}
                    onChange={(e) => setNewScreenGroup(e.target.value)}
                    className="w-full px-5 py-4 bg-slate-50 border-2 border-slate-100 rounded-2xl focus:outline-none focus:border-blue-500 transition font-medium"
                    placeholder="e.g. Administration"
                  />
                </div>
                
                <div className="flex gap-4 pt-4">
                  <button 
                    type="button"
                    onClick={() => setIsRegisterModalOpen(false)}
                    className="flex-1 bg-slate-100 text-slate-600 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-200 transition"
                  >
                    Cancel
                  </button>
                  <button 
                    type="submit"
                    disabled={isRegistering}
                    className="flex-1 bg-blue-600 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-blue-700 transition shadow-xl shadow-blue-100 disabled:opacity-50"
                  >
                    {isRegistering ? 'Registering...' : 'Confirm Registration'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
        {/* Confirmation Modal */}
        {confirmDialog.isOpen && (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[200] flex items-center justify-center p-6">
            <div className="bg-white rounded-[2.5rem] p-10 max-w-md w-full shadow-2xl border border-white/10 relative overflow-hidden animate-in zoom-in-95 duration-200">
              <div className={`absolute top-0 left-0 w-full h-2 ${confirmDialog.type === 'danger' ? 'bg-rose-500' : 'bg-blue-500'}`}></div>
              <h3 className="text-2xl font-black text-slate-900 mb-2 tracking-tight uppercase">{confirmDialog.title}</h3>
              <p className="text-slate-500 text-sm font-medium mb-8 leading-relaxed">{confirmDialog.message}</p>
              
              <div className="flex gap-4">
                <button 
                  onClick={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
                  className="flex-1 bg-slate-100 text-slate-600 py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-slate-200 transition"
                >
                  Cancel
                </button>
                <button 
                  onClick={confirmDialog.onConfirm}
                  className={`flex-1 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest transition shadow-xl ${
                    confirmDialog.type === 'danger' ? 'bg-rose-500 hover:bg-rose-600 shadow-rose-100' : 'bg-blue-600 hover:bg-blue-700 shadow-blue-100'
                  }`}
                >
                  {confirmDialog.confirmText || 'Confirm'}
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

const NavItem = ({ icon, label, active, onClick }: { icon: React.ReactNode, label: string, active: boolean, onClick: () => void }) => (
  <button 
    onClick={onClick}
    className={`w-full flex items-center gap-4 px-5 py-4 rounded-2xl transition font-black text-[11px] tracking-widest uppercase ${active ? 'bg-blue-600 text-white shadow-xl shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-white'}`}
  >
    {icon} <span>{label}</span>
  </button>
);

const StatCard = ({ label, value, color }: { label: string, value: string | number, color: 'blue' | 'green' | 'red' | 'yellow' }) => {
  const colors = {
    blue: 'bg-blue-600 text-white shadow-blue-100',
    green: 'bg-emerald-500 text-white shadow-emerald-100',
    red: 'bg-rose-500 text-white shadow-rose-100',
    yellow: 'bg-amber-500 text-white shadow-amber-100'
  };
  return (
    <div className={`p-8 rounded-[2.5rem] shadow-xl ${colors[color]}`}>
      <p className="text-[10px] font-black uppercase tracking-widest opacity-60 mb-2">{label}</p>
      <p className="text-5xl font-black tracking-tighter">{value}</p>
    </div>
  );
};

const EmergencyBtn = ({ color, label, onClick }: { color: string, label: string, onClick: () => void }) => (
  <button onClick={onClick} className={`w-full ${color} text-white font-black py-4 rounded-[1.25rem] shadow-lg hover:brightness-110 active:scale-95 transition flex items-center justify-center gap-2.5 text-[10px] tracking-widest border-b-4 border-black/10`}>
    <AlertTriangle size={18} /> {label}
  </button>
);

export default AdminDashboard;
