import { 
  collection, 
  getDocs, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  doc, 
  onSnapshot, 
  getDoc,
  setDoc,
  query,
  where,
  orderBy,
  getDocFromServer,
  writeBatch
} from 'firebase/firestore';
import { db, auth } from '../firebase';
import { 
  ScreenData, 
  EmergencyStatus, 
  GlobalConfig, 
  ScheduleItem, 
  Announcement, 
  AttendanceStats, 
  SchoolEvent,
  ScreenTheme
} from '../types';

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export const getScreens = async (): Promise<ScreenData[]> => {
  const path = 'screens';
  try {
    const querySnapshot = await getDocs(collection(db, path));
    return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as ScreenData));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
};

export const addScreen = async (screen: Partial<ScreenData>) => {
  const path = 'screens';
  try {
    const newDocRef = screen.id ? doc(db, 'screens', screen.id) : doc(collection(db, 'screens'));
    const screenData: Omit<ScreenData, 'id'> = {
      name: screen.name || 'New Screen',
      group: screen.group || 'Unassigned',
      lastSync: new Date().toISOString(),
      status: 'online',
      theme: screen.theme || 'modern',
      currentContent: screen.currentContent || 'schedule'
    };
    await setDoc(newDocRef, screenData);
    return { id: newDocRef.id, ...screenData };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    throw error;
  }
};

export const getGlobalConfig = async (): Promise<GlobalConfig> => {
  const path = 'config/global';
  try {
    const configRef = doc(db, 'config', 'global');
    const configSnap = await getDoc(configRef);
    if (configSnap.exists()) {
      return configSnap.data() as GlobalConfig;
    }
    // Default config if none exists
    const defaultConfig: GlobalConfig = {
      emergency: EmergencyStatus.NONE,
      assemblyMode: false,
      bellSchedule: [],
      prayerTimes: {},
      examCountdown: null,
      sessionCountdownMinutes: 5,
      bellDurationSeconds: 5
    };
    await setDoc(configRef, defaultConfig);
    return defaultConfig;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    throw error;
  }
};

export const updateScreenTheme = async (screenId: string, theme: ScreenTheme) => {
  const path = `screens/${screenId}`;
  try {
    await updateDoc(doc(db, 'screens', screenId), { theme });
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false };
  }
};

export const getScreenSchedule = async (screenId: string): Promise<ScheduleItem[]> => {
  const path = `screens/${screenId}/schedule/current`;
  try {
    const docSnap = await getDoc(doc(db, 'screens', screenId, 'schedule', 'current'));
    if (docSnap.exists()) {
      return (docSnap.data() as { items: ScheduleItem[] }).items || [];
    }
    // Fallback to collection if current doesn't exist
    const querySnapshot = await getDocs(collection(db, 'screens', screenId, 'schedule'));
    return querySnapshot.docs
      .filter(d => d.id !== 'current')
      .map(doc => ({ id: doc.id, ...doc.data() } as ScheduleItem));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return [];
  }
};

export const subscribeToScreenSchedule = (screenId: string, callback: (schedule: ScheduleItem[]) => void) => {
  const path = `screens/${screenId}/schedule/current`;
  return onSnapshot(doc(db, 'screens', screenId, 'schedule', 'current'), (docSnap) => {
    if (docSnap.exists()) {
      callback((docSnap.data() as { items: ScheduleItem[] }).items || []);
    } else {
      // Fallback: check collection
      getDocs(collection(db, 'screens', screenId, 'schedule')).then(querySnapshot => {
        const schedule = querySnapshot.docs
          .filter(d => d.id !== 'current')
          .map(doc => ({ id: doc.id, ...doc.data() } as ScheduleItem));
        callback(schedule);
      });
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.GET, path);
  });
};

export const updateEmergency = async (status: EmergencyStatus) => {
  return updateGlobalConfig({ emergency: status });
};

export const updateGlobalConfig = async (config: Partial<GlobalConfig>) => {
  const path = 'config/global';
  try {
    await updateDoc(doc(db, 'config', 'global'), config);
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false };
  }
};

export const updateScreenSchedule = async (screenId: string, schedule: ScheduleItem[]) => {
  const path = `screens/${screenId}/schedule/current`;
  try {
    await setDoc(doc(db, 'screens', screenId, 'schedule', 'current'), { 
      items: schedule,
      updatedAt: new Date().toISOString()
    });
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false };
  }
};

export const updateGroupSchedule = async (group: string, schedule: ScheduleItem[]) => {
  const path = `groups/${group}/schedule`;
  try {
    const docRef = doc(db, 'groups', group);
    await setDoc(docRef, { group, updatedAt: new Date().toISOString() });
    
    // Update master schedule for the group
    const masterRef = doc(db, 'masterSchedules', group);
    await setDoc(masterRef, { 
      group, 
      items: schedule,
      lastUpdated: new Date().toISOString()
    });

    // Update all screens in this group
    const screensQuery = query(collection(db, 'screens'), where('group', '==', group));
    const screensSnap = await getDocs(screensQuery);
    
    let screensUpdated = 0;
    const batch = writeBatch(db);
    
    screensSnap.docs.forEach(screenDoc => {
      const scheduleRef = doc(db, 'screens', screenDoc.id, 'schedule', 'current');
      batch.set(scheduleRef, { items: schedule });
      screensUpdated++;
    });
    
    await batch.commit();
    return { success: true, itemCount: schedule.length, screensUpdated };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false, itemCount: 0, screensUpdated: 0 };
  }
};

export const getMasterSchedules = async () => {
  const path = 'groups';
  try {
    const querySnapshot = await getDocs(collection(db, path));
    return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
};

export const deleteMasterSchedule = async (groupId: string) => {
  const path = `groups/${groupId}`;
  try {
    await deleteDoc(doc(db, 'groups', groupId));
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return { success: false };
  }
};

export const getMasterScheduleItems = async (groupId: string): Promise<ScheduleItem[]> => {
  const path = `masterSchedules/${groupId}`;
  try {
    const docSnap = await getDoc(doc(db, 'masterSchedules', groupId));
    if (docSnap.exists()) {
      return (docSnap.data() as { items: ScheduleItem[] }).items || [];
    }
    return [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return [];
  }
};

export const updateScreenGroup = async (screenId: string, group: string) => {
  const path = `screens/${screenId}`;
  try {
    await updateDoc(doc(db, 'screens', screenId), { group });
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false };
  }
};

export const updateMasterScheduleItem = async (groupId: string, itemId: string, data: Partial<ScheduleItem>) => {
  const path = `masterSchedules/${groupId}`;
  try {
    const docRef = doc(db, 'masterSchedules', groupId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      const items = (docSnap.data() as { items: ScheduleItem[] }).items || [];
      const updatedItems = items.map(item => item.id === itemId ? { ...item, ...data } : item);
      
      await updateDoc(docRef, { 
        items: updatedItems, 
        lastUpdated: new Date().toISOString() 
      });

      // Also update all screens in this group
      const screensQuery = query(collection(db, 'screens'), where('group', '==', groupId));
      const screensSnap = await getDocs(screensQuery);
      
      const batch = writeBatch(db);
      screensSnap.docs.forEach(screenDoc => {
        const scheduleRef = doc(db, 'screens', screenDoc.id, 'schedule', 'current');
        batch.set(scheduleRef, { items: updatedItems });
      });
      await batch.commit();

      return { success: true };
    }
    return { success: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false };
  }
};

export const updateScreenScheduleItem = async (screenId: string, itemId: string, data: Partial<ScheduleItem>) => {
  const path = `screens/${screenId}/schedule/current`;
  try {
    const docRef = doc(db, 'screens', screenId, 'schedule', 'current');
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      const items = (docSnap.data() as { items: ScheduleItem[] }).items || [];
      const updatedItems = items.map(item => item.id === itemId ? { ...item, ...data } : item);
      await updateDoc(docRef, { items: updatedItems });
      return { success: true };
    }
    return { success: false };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false };
  }
};

export const updateScreenStatus = async (screenId: string, status: ScreenData['status']) => {
  const path = `screens/${screenId}`;
  try {
    await updateDoc(doc(db, 'screens', screenId), { status });
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
    return { success: false };
  }
};

export const deleteScreen = async (screenId: string) => {
  const path = `screens/${screenId}`;
  try {
    await deleteDoc(doc(db, 'screens', screenId));
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return { success: false };
  }
};

export const getAnnouncements = async (): Promise<Announcement[]> => {
  const path = 'announcements';
  try {
    const querySnapshot = await getDocs(collection(db, path));
    return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Announcement));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
};

export const getAttendanceStats = async (): Promise<AttendanceStats> => {
  const path = 'stats/attendance';
  const defaultStats: AttendanceStats = { present: 850, absent: 45, late: 12, total: 907 };
  try {
    const docSnap = await getDoc(doc(db, 'stats', 'attendance'));
    if (docSnap.exists()) {
      return docSnap.data() as AttendanceStats;
    }
    return defaultStats;
  } catch (error) {
    console.warn('Firestore Read Error for Attendance Stats:', error);
    return defaultStats;
  }
};

export const getEvents = async (): Promise<SchoolEvent[]> => {
  const path = 'events';
  try {
    const querySnapshot = await getDocs(collection(db, path));
    return querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as SchoolEvent));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
    return [];
  }
};

export const addEvent = async (event: Omit<SchoolEvent, 'id'>) => {
  const path = 'events';
  try {
    const newDocRef = doc(collection(db, path));
    await setDoc(newDocRef, event);
    return { success: true, id: newDocRef.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
    return { success: false };
  }
};

export const deleteEvent = async (eventId: string) => {
  const path = `events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'events', eventId));
    return { success: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return { success: false };
  }
};

export const subscribeToGlobalConfig = (callback: (config: GlobalConfig) => void) => {
  const path = 'config/global';
  return onSnapshot(doc(db, 'config', 'global'), (docSnap) => {
    if (docSnap.exists()) {
      callback(docSnap.data() as GlobalConfig);
    }
  }, (error) => {
    handleFirestoreError(error, OperationType.GET, path);
  });
};
