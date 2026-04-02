
import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { 
  CloudSun, 
  Clock, 
  Megaphone, 
  AlertOctagon,
  Calendar,
  Layout,
  WifiOff,
  User,
  MapPin
} from 'lucide-react';
import { motion } from 'motion/react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { getAnnouncements, getScreenSchedule, getEvents, subscribeToScreenSchedule, getGlobalConfig } from '../services/dataService';
import { GlobalConfig, Announcement, EmergencyStatus, ScreenData, ScheduleItem, SchoolEvent } from '../types';
import { generateDailyQuote } from '../services/geminiService';

interface ScreenDisplayProps {
  emergency: EmergencyStatus;
}

const ScreenDisplay: React.FC<ScreenDisplayProps> = ({ emergency }) => {
  const { screenId } = useParams<{ screenId: string }>();
  const [screenData, setScreenData] = useState<ScreenData | null>(null);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [schedule, setSchedule] = useState<ScheduleItem[]>([]);
  const [events, setEvents] = useState<SchoolEvent[]>([]);
  const [quote, setQuote] = useState("");
  const [time, setTime] = useState(new Date());
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [globalConfig, setGlobalConfig] = useState<GlobalConfig | null>(null);

  const parseTimeRange = (timeStr: string, baseDate: Date) => {
    const parts = timeStr.split(/[-—]/).map(p => p.trim());
    if (parts.length !== 2) return null;
    
    const parseTime = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      const d = new Date(baseDate);
      d.setHours(h, m, 0, 0);
      return d;
    };

    return { start: parseTime(parts[0]), end: parseTime(parts[1]) };
  };

  // Bell Sound Effect
  const playBell = (url?: string, durationSeconds: number = 5) => {
    const audioUrl = url || 'https://assets.mixkit.co/active_storage/sfx/1005/1005-preview.mp3';
    const audio = new Audio(audioUrl);
    audio.loop = true;
    audio.play().catch(e => console.log("Audio play blocked:", e));
    
    setTimeout(() => {
      audio.pause();
      audio.currentTime = 0;
    }, durationSeconds * 1000);
  };

  const lastCheckedMinuteRef = useRef<number | null>(null);

  // Separate useEffect for the clock and bell to ensure it has latest schedule and globalConfig
  useEffect(() => {
    const timeTimer = setInterval(() => {
      const now = new Date();
      setTime(now);

      const currentMinute = now.getMinutes();
      if (lastCheckedMinuteRef.current !== currentMinute) {
        lastCheckedMinuteRef.current = currentMinute;
        
        const dayMap: { [key: string]: string } = {
          'Sunday': 'Su', 'Monday': 'Mo', 'Tuesday': 'Tu', 'Wednesday': 'We', 'Thursday': 'Th', 'Friday': 'Fr', 'Saturday': 'Sa'
        };
        const currentDayName = now.toLocaleDateString([], { weekday: 'long' });
        const currentDayCode = dayMap[currentDayName];
        const daySchedule = schedule.filter(item => !item.day || item.day === currentDayCode);

        let shouldRing = false;
        daySchedule.forEach(item => {
          const range = parseTimeRange(item.time, now);
          if (range) {
            if ((now.getHours() === range.start.getHours() && now.getMinutes() === range.start.getMinutes()) ||
                (now.getHours() === range.end.getHours() && now.getMinutes() === range.end.getMinutes())) {
              shouldRing = true;
            }
          }
        });
        
        if (shouldRing) {
          playBell(globalConfig?.bellSoundUrl, globalConfig?.bellDurationSeconds);
        }
      }
    }, 1000);

    return () => clearInterval(timeTimer);
  }, [schedule, globalConfig]);

  useEffect(() => {
    if (!screenId) return;

    // Real-time screen data
    const unsubscribeScreen = onSnapshot(doc(db, 'screens', screenId), (docSnap) => {
      if (docSnap.exists()) {
        setScreenData({ id: docSnap.id, ...docSnap.data() } as ScreenData);
        setNotFound(false);
      } else {
        setNotFound(true);
      }
      setLoading(false);
    });

    // Real-time schedule
    const unsubscribeSchedule = subscribeToScreenSchedule(screenId, (s) => {
      setSchedule(s);
    });

    const fetchData = async () => {
      try {
        const [a, q, e, g] = await Promise.all([
          getAnnouncements(),
          generateDailyQuote(),
          getEvents(),
          getGlobalConfig()
        ]);
        setAnnouncements(a);
        setQuote(q);
        setEvents(e);
        setGlobalConfig(g);
      } catch (err) {
        console.error("Data fetch error:", err);
      }
    };

    fetchData();
    const interval = setInterval(fetchData, 60000); // Refresh announcements/quote every minute

    return () => {
      unsubscribeScreen();
      unsubscribeSchedule();
      clearInterval(interval);
    };
  }, [screenId]);

  if (notFound) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-950 text-white p-24 text-center">
        <WifiOff size={160} className="mb-12 text-rose-600 animate-pulse" />
        <h1 className="text-6xl font-black mb-8 uppercase tracking-tighter">Device Not Found</h1>
        <div className="bg-white/5 backdrop-blur-xl border border-white/10 p-12 rounded-[4rem] max-w-4xl shadow-2xl">
          <p className="text-3xl text-slate-400 font-bold leading-relaxed uppercase tracking-widest mb-6">
            Hardware ID: <span className="text-blue-500 font-mono">{screenId}</span>
          </p>
          <p className="text-xl text-slate-500 font-medium">Please verify this ID in the Admin Panel or check the URL assignment for this display node.</p>
        </div>
      </div>
    );
  }

  if (loading || !screenData) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-900 text-white font-black p-20 text-center">
        <div className="w-24 h-24 border-8 border-blue-600 border-t-transparent rounded-full animate-spin mb-10 shadow-2xl"></div>
        <p className="text-4xl uppercase tracking-[0.5em] opacity-40 animate-pulse">Syncing Display Node...</p>
      </div>
    );
  }

  // Render Emergency View Override
  if (emergency !== EmergencyStatus.NONE && emergency !== EmergencyStatus.CLEAR) {
    const emergencyColors = {
      [EmergencyStatus.LOCKDOWN]: 'bg-rose-700',
      [EmergencyStatus.EVACUATION]: 'bg-orange-600',
      [EmergencyStatus.SHELTER]: 'bg-blue-800',
    };
    return (
      <div className={`h-screen w-full flex flex-col items-center justify-center text-white p-24 ${emergencyColors[emergency as keyof typeof emergencyColors] || 'bg-red-900'} emergency-pulse`}>
        <AlertOctagon size={320} className="mb-16 drop-shadow-[0_0_50px_rgba(255,255,255,0.4)]" />
        <h1 className="text-[14rem] font-black mb-10 leading-none tracking-tighter uppercase drop-shadow-2xl">{emergency}</h1>
        <div className="bg-white/10 backdrop-blur-2xl border-4 border-white/20 p-16 rounded-[5rem] text-center max-w-7xl shadow-2xl">
          <p className="text-7xl font-black uppercase tracking-widest leading-tight">Emergency Active.<br/>Wait for staff instruction.</p>
        </div>
        <div className="absolute bottom-20 text-center opacity-40 uppercase tracking-[0.8em] font-black text-3xl">
          AUTHORIZED NETWORK LOCKDOWN • {time.toLocaleTimeString()}
        </div>
        <audio autoPlay loop src="https://assets.mixkit.co/active_storage/sfx/1005/1005-preview.mp3" />
      </div>
    );
  }

  // Handle Stopped or Archived State
  if (screenData.status === 'stopped' || screenData.status === 'archived') {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-slate-950 text-white p-20 text-center">
        <div className="w-32 h-32 bg-slate-900 rounded-full flex items-center justify-center mb-10 border border-white/10">
          <WifiOff size={64} className="text-slate-600" />
        </div>
        <h1 className="text-5xl font-black mb-4 uppercase tracking-tighter">Display Offline</h1>
        <p className="text-xl text-slate-500 font-bold uppercase tracking-widest max-w-2xl">
          This display unit has been {screenData.status} by the central administrator.
        </p>
        <div className="mt-12 text-[10px] font-black text-slate-700 uppercase tracking-[0.5em]">
          Hardware Node: {screenId} • Status: {screenData.status.toUpperCase()}
        </div>
      </div>
    );
  }

  const getCountdown = () => {
    if (!globalConfig || !globalConfig.sessionCountdownMinutes) return null;
    
    const now = time;
    const dayMap: { [key: string]: string } = {
      'Sunday': 'Su', 'Monday': 'Mo', 'Tuesday': 'Tu', 'Wednesday': 'We', 'Thursday': 'Th', 'Friday': 'Fr', 'Saturday': 'Sa'
    };
    const currentDayName = now.toLocaleDateString([], { weekday: 'long' });
    const currentDayCode = dayMap[currentDayName];
    const daySchedule = schedule.filter(item => !item.day || item.day === currentDayCode);

    for (const item of daySchedule) {
      const range = parseTimeRange(item.time, now);
      if (range && now >= range.start && now <= range.end) {
        const timeLeft = range.end.getTime() - now.getTime();
        const secondsLeft = Math.ceil(timeLeft / 1000);
        const minutesLeft = secondsLeft / 60;
        
        if (minutesLeft <= globalConfig.sessionCountdownMinutes && secondsLeft > 0) {
          const minutes = Math.floor(secondsLeft / 60);
          const seconds = secondsLeft % 60;
          return {
            activity: item.activity,
            minutes,
            seconds
          };
        }
      }
    }
    return null;
  };

  const countdown = getCountdown();

  if (!hasInteracted) {
    return (
      <div 
        className="h-screen w-full flex flex-col items-center justify-center bg-blue-600 text-white cursor-pointer transition-all hover:bg-blue-700"
        onClick={() => setHasInteracted(true)}
      >
        <div className="w-32 h-32 bg-white/20 rounded-full flex items-center justify-center mb-8 animate-pulse">
          <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>
        </div>
        <h1 className="text-5xl font-black mb-4 uppercase tracking-tighter">Initialize Display</h1>
        <p className="text-xl font-medium text-blue-100 uppercase tracking-widest">Click anywhere to enable audio & start</p>
      </div>
    );
  }

  return (
    <div className="h-screen w-full bg-slate-50 flex flex-col overflow-hidden relative font-sans text-slate-900">
      
      {/* HEADER SECTION */}
      <header className="h-20 md:h-32 bg-white flex items-center justify-between px-4 md:px-12 shadow-sm z-20 border-b border-slate-200 shrink-0">
        <div className="flex items-center gap-4 md:gap-8">
          {/* Logo */}
          <div className="w-12 h-12 md:w-20 md:h-20 bg-blue-600 rounded-xl md:rounded-2xl flex items-center justify-center text-white shadow-lg overflow-hidden ring-2 md:ring-4 ring-blue-50">
             <img src="https://picsum.photos/400/400?school" alt="School Logo" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
          </div>
          {/* School & Class Names */}
          <div className="hidden md:block">
            <h1 className="text-xl md:text-3xl font-extrabold text-slate-900 tracking-tight leading-none uppercase">Educare Academy</h1>
            <p className="text-[8px] md:text-[10px] text-slate-400 font-bold uppercase tracking-[0.3em] mt-2">Excellence in Digital Learning</p>
          </div>
          
          <div className="hidden md:block h-10 w-px bg-slate-200 mx-4"></div>
          
          <div className="bg-blue-600 text-white px-3 py-1 md:px-5 md:py-2 rounded-lg md:rounded-xl shadow-md shadow-blue-100">
            <p className="text-sm md:text-lg font-black uppercase tracking-widest leading-none">{screenData.name}</p>
          </div>
        </div>
        
        {/* Countdown Display */}
        {countdown && (
          <div className="bg-rose-600 text-white px-4 py-2 md:px-8 md:py-4 rounded-xl md:rounded-2xl shadow-lg animate-pulse flex items-center gap-2 md:gap-4">
            <Clock size={20} className="md:size-8" />
            <div>
              <p className="text-[8px] md:text-xs font-black uppercase tracking-widest opacity-80">{countdown.activity} Ends In</p>
              <p className="text-xl md:text-4xl font-black tabular-nums">
                {countdown.minutes}:{countdown.seconds.toString().padStart(2, '0')}
              </p>
            </div>
          </div>
        )}
        
        {/* Time & Weather */}
        <div className="flex gap-4 md:gap-12 items-center">
          <div className="text-right">
            <p className="text-2xl md:text-6xl font-black text-slate-900 tabular-nums leading-none tracking-tighter">
              {time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </p>
            <p className="hidden md:block text-sm font-bold text-slate-400 uppercase tracking-widest mt-1">
              {time.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}
            </p>
          </div>
          <div className="hidden md:flex items-center gap-5 bg-slate-50 px-6 py-3 rounded-2xl border border-slate-100 shadow-sm">
             <CloudSun size={40} className="text-amber-500" />
             <div className="text-left">
                <p className="text-2xl font-black leading-none text-slate-800">28°C</p>
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-1">Sunny</p>
             </div>
          </div>
        </div>
      </header>

      {/* MAIN SECTION */}
      <div className="flex-1 flex flex-col md:flex-row p-4 md:p-8 gap-4 md:gap-8 relative overflow-hidden">
        {/* Left Column: Timetable */}
        <div className="flex-[2] bg-white rounded-2xl md:rounded-[2rem] shadow-sm flex flex-col border border-slate-200 relative overflow-hidden">
           <div className="p-4 md:p-8 border-b border-slate-100 flex items-center justify-between bg-slate-50/30">
              <h2 className="text-lg md:text-2xl font-black flex items-center gap-2 md:gap-3 text-slate-800 uppercase tracking-tight">
                 <Clock className="text-blue-600" size={20} md:size={28} /> Daily Timetable
              </h2>
              <div className="flex items-center gap-2 md:gap-3">
                <span className="bg-emerald-50 text-emerald-600 px-2 py-1 md:px-3 md:py-1.5 rounded-lg font-black text-[8px] md:text-[9px] uppercase tracking-widest border border-emerald-100 flex items-center gap-2">
                  <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></div>
                  <span className="hidden md:inline">Network: </span>Online
                </span>
                <span className="bg-slate-100 text-slate-500 px-2 py-1 md:px-3 md:py-1.5 rounded-lg font-black text-[8px] md:text-[9px] uppercase tracking-widest border border-slate-200">
                  {screenData.group}
                </span>
              </div>
           </div>
           
            <div className="p-4 md:p-8 flex-1 overflow-hidden flex flex-col">
              {(() => {
                const dayMap: { [key: string]: string } = {
                  'Sunday': 'Su', 'Monday': 'Mo', 'Tuesday': 'Tu', 'Wednesday': 'We', 'Thursday': 'Th', 'Friday': 'Fr', 'Saturday': 'Sa'
                };
                const currentDayName = time.toLocaleDateString([], { weekday: 'long' });
                const currentDayCode = dayMap[currentDayName];
                const daySchedule = schedule
                  .filter(item => !item.day || item.day === currentDayCode)
                  .sort((a, b) => {
                    const rangeA = parseTimeRange(a.time, time);
                    const rangeB = parseTimeRange(b.time, time);
                    if (!rangeA || !rangeB) return 0;
                    return rangeA.start.getTime() - rangeB.start.getTime();
                  });

                let nextPeriod: ScheduleItem | null = null;
                let countdownText = "";

                const scheduleWithStatus = daySchedule.map(item => {
                  const range = parseTimeRange(item.time, time);
                  let status: 'COMPLETED' | 'IN PROGRESS' | 'UP NEXT' = 'UP NEXT';
                  
                  if (range) {
                    if (time > range.end) status = 'COMPLETED';
                    else if (time >= range.start && time <= range.end) status = 'IN PROGRESS';
                    else {
                      status = 'UP NEXT';
                      if (!nextPeriod) {
                        nextPeriod = item;
                        const diff = range.start.getTime() - time.getTime();
                        const mins = Math.floor(diff / 60000);
                        const secs = Math.floor((diff % 60000) / 1000);
                        countdownText = `${mins}m ${secs}s`;
                      }
                    }
                  }
                  return { ...item, status };
                });

                 return (
                   <div className="h-full flex flex-col">
                     {nextPeriod && (
                       <motion.div 
                         initial={{ opacity: 0, y: -20 }}
                         animate={{ opacity: 1, y: 0 }}
                         className="mb-8 p-8 bg-blue-600 rounded-[3rem] shadow-2xl shadow-blue-200 flex items-center justify-between relative overflow-hidden"
                       >
                         <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full -mr-32 -mt-32 blur-3xl"></div>
                         <div className="relative z-10">
                           <p className="text-[10px] font-black text-blue-100 uppercase tracking-[0.4em] mb-2">Next Period Starts In</p>
                           <p className="text-6xl font-black text-white tabular-nums tracking-tighter leading-none">{countdownText}</p>
                         </div>
                         <div className="text-right relative z-10">
                           <p className="text-xl font-black text-white uppercase tracking-tight mb-1">{nextPeriod.activity}</p>
                           <div className="flex items-center justify-end gap-2 text-blue-100">
                             <Clock size={16} />
                             <span className="text-sm font-bold">{nextPeriod.time}</span>
                           </div>
                         </div>
                       </motion.div>
                     )}

                     <div className="flex-1 relative">
                       <motion.div 
                         className="flex gap-6 overflow-x-auto pb-8 no-scrollbar h-full items-center"
                         style={{ scrollSnapType: 'x mandatory' }}
                       >
                         {scheduleWithStatus.length > 0 ? scheduleWithStatus.map((item, idx) => {
                           const isInProgress = item.status === 'IN PROGRESS';
                           const isCompleted = item.status === 'COMPLETED';
                           
                           return (
                             <motion.div 
                               key={item.id} 
                               initial={{ opacity: 0, scale: 0.9 }}
                               animate={{ opacity: 1, scale: isInProgress ? 1.05 : 1 }}
                               className={`min-w-[280px] sm:min-w-[350px] h-[250px] sm:h-[300px] p-6 sm:p-8 rounded-[2rem] sm:rounded-[3rem] border-2 transition-all duration-500 flex flex-col justify-between relative overflow-hidden snap-center ${
                                 isInProgress 
                                   ? 'bg-white border-blue-400 shadow-2xl shadow-blue-100 ring-4 ring-blue-50' 
                                   : isCompleted 
                                     ? 'bg-slate-50 border-slate-100 opacity-40' 
                                     : 'bg-white border-slate-100 shadow-sm'
                               }`}
                             >
                               {isInProgress && (
                                 <div className="absolute top-0 right-0 w-24 h-24 bg-blue-50 rounded-full -mr-12 -mt-12 blur-2xl"></div>
                               )}
                               
                               <div>
                                 <div className="flex justify-between items-start mb-6">
                                   <span className={`text-[10px] font-black uppercase tracking-widest ${isInProgress ? 'text-blue-600' : 'text-slate-400'}`}>
                                     Period {item.period || idx + 1}
                                   </span>
                                   {isInProgress && (
                                     <span className="px-3 py-1 bg-blue-600 text-white rounded-full text-[8px] font-black uppercase tracking-widest animate-pulse">
                                       Live Now
                                     </span>
                                   )}
                                 </div>
                                 <h3 className={`text-3xl font-black tracking-tight uppercase leading-tight mb-4 ${isCompleted ? 'text-slate-300' : 'text-slate-800'}`}>
                                   {item.activity}
                                 </h3>
                               </div>

                               <div className="space-y-3">
                                 <div className="flex items-center gap-3">
                                   <div className={`p-2 rounded-lg ${isInProgress ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-400'}`}>
                                     <Clock size={16} />
                                   </div>
                                   <span className={`text-sm font-bold ${isCompleted ? 'text-slate-300' : 'text-slate-600'}`}>
                                     {item.time}
                                   </span>
                                 </div>
                                 {item.teacher && (
                                   <div className="flex items-center gap-3">
                                     <div className={`p-2 rounded-lg ${isInProgress ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-400'}`}>
                                       <User size={16} />
                                     </div>
                                     <span className={`text-sm font-bold ${isCompleted ? 'text-slate-300' : 'text-slate-600'}`}>
                                       {item.teacher}
                                     </span>
                                   </div>
                                 )}
                                 <div className="flex items-center gap-3">
                                   <div className={`p-2 rounded-lg ${isInProgress ? 'bg-blue-50 text-blue-600' : 'bg-slate-100 text-slate-400'}`}>
                                     <MapPin size={16} />
                                   </div>
                                   <span className={`text-sm font-bold ${isCompleted ? 'text-slate-300' : 'text-slate-600'}`}>
                                     {item.room || 'Room 101'}
                                   </span>
                                 </div>
                               </div>
                             </motion.div>
                           );
                         }) : (
                           <div className="w-full flex flex-col items-center justify-center text-slate-200 gap-6 opacity-40 py-20">
                             <Layout size={100} />
                             <p className="text-2xl font-black uppercase tracking-widest italic">No classes scheduled for {currentDayName}</p>
                           </div>
                         )}
                       </motion.div>
                     </div>
                   </div>
                 );
              })()}
           </div>
        </div>

        {/* Right Column: Quote & Info */}
        <div className="flex-1 flex flex-col gap-8">
          <div className="bg-slate-900 p-8 rounded-[2rem] shadow-xl border-l-8 border-blue-600 flex-1 flex flex-col justify-center">
            <span className="text-blue-500 font-black text-[10px] uppercase tracking-[0.3em] mb-4 block">Thought of the Day</span>
            <p className="text-2xl font-bold italic text-slate-100 leading-relaxed tracking-tight">"{quote}"</p>
          </div>

          <div className="bg-white p-8 rounded-[2rem] shadow-sm border border-slate-200">
            <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Upcoming Events</h4>
            <div className="space-y-3">
              {events.length > 0 ? events.slice(0, 3).map(event => (
                <div key={event.id} className="flex items-center gap-4 p-4 bg-slate-50 rounded-xl border border-slate-100">
                  <div className={`w-10 h-10 ${event.type === 'academic' ? 'bg-blue-100 text-blue-600' : 'bg-rose-100 text-rose-600'} rounded-lg flex flex-col items-center justify-center shrink-0`}>
                    <span className="text-[8px] font-black leading-none uppercase">{new Date(event.date).toLocaleDateString([], { month: 'short' })}</span>
                    <span className="text-base font-black leading-none">{new Date(event.date).getDate()}</span>
                  </div>
                  <div className="overflow-hidden">
                    <p className="text-xs font-black text-slate-800 truncate">{event.title}</p>
                    <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest truncate">{event.location}</p>
                  </div>
                </div>
              )) : (
                <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest text-center py-4">No upcoming events</p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* FOOTER SECTION */}
      <footer className="h-24 bg-slate-950 flex items-center overflow-hidden shrink-0 relative z-30 shadow-2xl">
         <div className="h-full bg-rose-600 flex items-center justify-center text-white px-10 z-40 relative border-r border-rose-500 shadow-xl">
            <Megaphone size={28} className="drop-shadow-lg" />
            <div className="ml-4">
              <p className="font-black uppercase tracking-[0.3em] text-[8px] leading-none mb-1 opacity-70">Campus</p>
              <p className="font-black uppercase tracking-widest text-lg leading-none">Alerts</p>
            </div>
         </div>
         
         <div className="flex-1 overflow-hidden relative h-full flex items-center">
            <div className="whitespace-nowrap flex animate-[ticker_40s_linear_infinite] px-10 text-white font-medium text-xl uppercase tracking-widest">
               {announcements.length > 0 ? announcements.map((a, i) => (
                 <span key={a.id} className="mx-20 flex items-center gap-8">
                   <div className={`w-2.5 h-2.5 rounded-full ${i % 2 === 0 ? 'bg-blue-400' : 'bg-rose-400'}`}></div>
                   <span className="text-blue-400 font-black mr-2 tracking-tight">[{a.type.toUpperCase()}]</span> {a.title}: {a.content}
                 </span>
               )) : (
                 <span className="mx-20 flex items-center gap-8 opacity-30 italic font-medium">
                   Synchronizing campus broadcast stream • Welcome to Educare Academy • Stay safe
                 </span>
               )}
               {/* Marquee duplication */}
               {announcements.map((a, i) => (
                 <span key={`${a.id}-dup`} className="mx-20 flex items-center gap-8">
                   <div className={`w-2.5 h-2.5 rounded-full ${i % 2 === 0 ? 'bg-blue-400' : 'bg-rose-400'}`}></div>
                   <span className="text-blue-400 font-black mr-2 tracking-tight">[{a.type.toUpperCase()}]</span> {a.title}: {a.content}
                 </span>
               ))}
            </div>
         </div>
      </footer>

      <style>{`
        @keyframes ticker {
          0% { transform: translateX(0); }
          100% { transform: translateX(-50%); }
        }
        .custom-scrollbar::-webkit-scrollbar {
          width: 12px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #e2e8f0;
          border-radius: 20px;
          border: 4px solid white;
        }
      `}</style>
    </div>
  );
};

export default ScreenDisplay;
