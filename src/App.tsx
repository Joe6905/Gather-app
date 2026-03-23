import React, { useState, useEffect, useRef, Component } from 'react';
import { 
  auth, 
  db, 
  signInWithPopup,
  googleProvider,
  onAuthStateChanged, 
  User,
  doc, 
  setDoc, 
  getDoc, 
  collection, 
  addDoc, 
  deleteDoc, 
  updateDoc, 
  onSnapshot, 
  serverTimestamp, 
  query, 
  orderBy, 
  limit,
  OperationType,
  handleFirestoreError,
  testConnection
} from './firebase';
import { 
  LogIn, 
  User as UserIcon, 
  Loader2, 
  Plus, 
  Link as LinkIcon, 
  ChevronLeft, 
  Moon, 
  Sun, 
  MessageSquare, 
  Menu, 
  X, 
  Trash2, 
  Mic, 
  Phone, 
  Camera, 
  Send,
  Crown,
  Map as MapIcon,
  Circle,
  AlertTriangle,
  MicOff,
  Volume2,
  VolumeX
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import L from 'leaflet';
import { cn } from './lib/utils';

// --- Constants ---
const COLORS = ['#e63946', '#2a9d8f', '#e76f51', '#457b9d', '#8338ec', '#fb8500', '#06d6a0', '#ef476f', '#118ab2', '#ffd166'];
const MAP_STYLES = {
  standard: { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attr: '© OpenStreetMap', maxZoom: 19, noInvert: false },
  dark: { url: 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', attr: '© CARTO', maxZoom: 19, noInvert: true },
  satellite: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', attr: '© Esri', maxZoom: 18, noInvert: true },
  terrain: { url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', attr: '© OpenStreetMap', maxZoom: 17, noInvert: false },
  topo: { url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', attr: '© Esri', maxZoom: 18, noInvert: true }
};

// --- Types ---
type Screen = 'splash' | 'login' | 'choice' | 'join' | 'create' | 'map' | 'kicked';
type MapStyleKey = keyof typeof MAP_STYLES;

interface Member {
  id: string;
  name: string;
  latitude?: number;
  longitude?: number;
  lastUpdated?: number;
  color: string;
  kicked?: boolean;
  deviceId: string;
  online?: boolean;
  isMe?: boolean;
}

interface ChatMsg {
  id: string;
  text?: string;
  senderId?: string;
  senderName?: string;
  color?: string;
  ts?: any;
  system?: boolean;
  isVoice?: boolean;
  audioUrl?: string;
  duration?: number;
  isPhoto?: boolean;
  photoUrl?: string;
  caption?: string;
}

// --- Helpers ---
const genId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const randColor = () => COLORS[Math.floor(Math.random() * COLORS.length)];
const toRad = (d: number) => d * Math.PI / 180;
const calcDist = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};
const fmtDist = (m: number) => m < 1000 ? `${Math.round(m)}m` : `${(m / 1000).toFixed(1)}km`;
const fmtTime = (ts: any) => {
  if (!ts) return '';
  const date = ts.toMillis ? new Date(ts.toMillis()) : new Date(ts);
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};

// --- Components ---
interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorInfo: string | null;
}

class ErrorBoundary extends Component<any, any> {
  state = { hasError: false, errorInfo: null };

  static getDerivedStateFromError(error: any) {
    return { hasError: true, errorInfo: error.message };
  }

  render() {
    if (this.state.hasError) {
      let details: any = null;
      try {
        details = JSON.parse(this.state.errorInfo || '');
      } catch (e) {}

      return (
        <div className="min-h-screen bg-[#f5f4f0] dark:bg-[#0d1117] flex items-center justify-center p-6">
          <div className="bg-white dark:bg-[#161b22] p-10 rounded-[32px] shadow-xl border border-red-500/20 max-w-md w-full text-center">
            <AlertTriangle className="w-16 h-16 text-red-500 mx-auto mb-6" />
            <h2 className="font-syne text-2xl font-extrabold mb-4">Something went wrong</h2>
            <p className="text-[#8a8880] mb-6">
              {details ? `Firestore error: ${details.error}` : 'An unexpected error occurred.'}
            </p>
            {details && (
              <div className="text-left bg-black/5 dark:bg-white/5 p-4 rounded-xl mb-6 overflow-auto max-h-40">
                <pre className="text-[10px] font-mono text-[#8a8880]">
                  {JSON.stringify(details, null, 2)}
                </pre>
              </div>
            )}
            <button 
              onClick={() => window.location.reload()}
              className="w-full bg-[#2d6a4f] text-white py-4 rounded-2xl font-bold hover:opacity-90 transition-opacity"
            >
              Reload Application
            </button>
          </div>
        </div>
      );
    }
    return (this as any).props.children;
  }
}

export default function App() {
  // --- State ---
  const [screen, setScreen] = useState<Screen>('splash');
  const [user, setUser] = useState<User | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [myName, setMyName] = useState<string>('');
  const [groupCode, setGroupCode] = useState<string>('');
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminId, setAdminId] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('gather-dark') === 'true');
  const [mapStyle, setMapStyle] = useState<MapStyleKey>(() => (localStorage.getItem('gather-map-style') as MapStyleKey) || 'standard');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTab, setActiveTab] = useState<'members' | 'chat'>('members');
  const [unreadChat, setUnreadChat] = useState(0);
  const [myPos, setMyPos] = useState<{ lat: number; lng: number } | null>(null);
  const [kickReason, setKickReason] = useState<'removed' | 'deleted' | null>(null);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState<{ title: string; body: string; onConfirm: () => void } | null>(null);
  const [isVoiceActive, setIsVoiceActive] = useState(false);
  const [voiceMembers, setVoiceMembers] = useState<string[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [voiceJoinTime, setVoiceJoinTime] = useState<number>(0);

  // --- Refs ---
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<Record<string, { marker: L.Marker; data: Member }>>({});
  const watchIdRef = useRef<number | null>(null);
  const updateIntervalRef = useRef<any>(null);
  const memberDocRef = useRef<any>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const typingTimeoutRef = useRef<any>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({});

  // --- Theme ---
  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('gather-dark', String(darkMode));
  }, [darkMode]);

  // --- Auth & Session ---
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        setMyName(currentUser.displayName || 'Anonymous');
        setScreen('choice');
        testConnection(); // Test connection after auth
      } else {
        setScreen('login');
      }
    });

    return () => unsubscribe();
  }, []);

  // --- Map Initialization ---
  useEffect(() => {
    if (screen === 'map' && !mapRef.current) {
      console.log('Initializing map...');
      const container = document.getElementById('map');
      if (container) {
        try {
          const map = L.map(container, { zoomControl: true }).setView([myPos?.lat || 20, myPos?.lng || 0], 15);
          const cfg = MAP_STYLES[mapStyle];
          L.tileLayer(cfg.url, { attribution: cfg.attr, maxZoom: cfg.maxZoom, subdomains: 'abcd' }).addTo(map);
          mapRef.current = map;
          
          // Force a resize check after a short delay to ensure visibility
          setTimeout(() => {
            if (mapRef.current) {
              mapRef.current.invalidateSize();
              console.log('Map size invalidated');
            }
          }, 200);
        } catch (e) {
          console.error('Map initialization error:', e);
        }
      } else {
        console.error('Map container not found');
      }
    }
    
    return () => {
      if (mapRef.current) {
        console.log('Cleaning up map...');
        mapRef.current.remove();
        mapRef.current = null;
        markersRef.current = {};
      }
    };
  }, [screen]);

  // --- Re-sync markers when map is ready ---
  useEffect(() => {
    if (screen === 'map' && mapRef.current && members.length > 0) {
      members.forEach(m => {
        if (m.latitude && m.longitude) {
          updateMarker(m.id, m);
        }
      });
    }
  }, [screen, members.length]); // Re-run when map is ready or members change

  // --- Move map to myPos when first available ---
  useEffect(() => {
    if (screen === 'map' && mapRef.current && myPos && !markersRef.current[user?.uid || '']) {
      mapRef.current.setView([myPos.lat, myPos.lng], 15);
    }
  }, [myPos, screen]);

  // --- Map Style Update ---
  useEffect(() => {
    if (screen === 'map' && mapRef.current) {
      const cfg = MAP_STYLES[mapStyle];
      mapRef.current.eachLayer((layer) => {
        if (layer instanceof L.TileLayer) {
          mapRef.current?.removeLayer(layer);
        }
      });
      L.tileLayer(cfg.url, { attribution: cfg.attr, maxZoom: cfg.maxZoom, subdomains: 'abcd' }).addTo(mapRef.current);
      localStorage.setItem('gather-map-style', mapStyle);
      
      const mapEl = document.getElementById('map');
      if (mapEl) {
        if (cfg.noInvert) mapEl.classList.add('no-invert');
        else mapEl.classList.remove('no-invert');
      }
    }
  }, [mapStyle]);

  // --- Geolocation Tracking ---
  useEffect(() => {
    if (screen === 'map' && myName) {
      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          setMyPos({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        },
        (err) => console.warn('Watch error:', err),
        { enableHighAccuracy: true, maximumAge: 5000 }
      );

      updateIntervalRef.current = setInterval(async () => {
        if (myPos && memberDocRef.current) {
          try {
            await updateDoc(memberDocRef.current, {
              latitude: myPos.lat,
              longitude: myPos.lng,
              lastUpdated: Date.now(),
            });
          } catch (e) {
            handleFirestoreError(e, OperationType.UPDATE, memberDocRef.current.path);
          }
        }
      }, 7000);
    }

    return () => {
      if (watchIdRef.current !== null) navigator.geolocation.clearWatch(watchIdRef.current);
      if (updateIntervalRef.current) clearInterval(updateIntervalRef.current);
    };
  }, [screen, myName, myPos]);

  // --- Firestore Subscriptions ---
  useEffect(() => {
    if (screen === 'map' && groupCode) {
      // 1. Members
      const unsubMembers = onSnapshot(collection(db, 'groups', groupCode, 'members'), (snapshot) => {
        const now = Date.now();
        const newMembers: Member[] = [];
        snapshot.forEach((snap) => {
          const d = snap.data() as any;
          if (d.kicked) return;
          const isMe = snap.id === memberDocRef.current?.id;
          const online = (now - (d.lastUpdated || 0)) < 60000;
          newMembers.push({ id: snap.id, ...d, online, isMe });
          updateMarker(snap.id, { ...d, id: snap.id, online, isMe });
        });
        
        // Remove old markers
        Object.keys(markersRef.current).forEach((id) => {
          if (!newMembers.find((m) => m.id === id)) {
            markersRef.current[id].marker.remove();
            delete markersRef.current[id];
          }
        });
        
        setMembers(newMembers);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, `groups/${groupCode}/members`);
      });

      // 2. Group Meta
      const unsubGroup = onSnapshot(doc(db, 'groups', groupCode), (snap) => {
        if (!snap.exists()) {
          handleKicked('deleted');
          return;
        }
        const data = snap.data();
        setAdminId(data.adminId);
        setIsAdmin(memberDocRef.current?.id === data.adminId);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, `groups/${groupCode}`);
      });

      // 3. Chat
      const chatQuery = query(collection(db, 'groups', groupCode, 'chat'), orderBy('ts'), limit(100));
      const unsubChat = onSnapshot(chatQuery, (snapshot) => {
        const msgs: ChatMsg[] = [];
        snapshot.forEach((snap) => {
          msgs.push({ id: snap.id, ...snap.data() } as ChatMsg);
        });
        setChatMsgs(msgs);
        
        // Unread badge logic
        const lastMsg = msgs[msgs.length - 1];
        if (lastMsg && lastMsg.senderId !== memberDocRef.current?.id && (activeTab !== 'chat' || !sidebarOpen)) {
          setUnreadChat((prev) => prev + 1);
        }
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, `groups/${groupCode}/chat`);
      });

      // 4. Typing
      const unsubTyping = onSnapshot(collection(db, 'groups', groupCode, 'typing'), (snapshot) => {
        const typing: string[] = [];
        snapshot.forEach((snap) => {
          const d = snap.data();
          if (snap.id !== memberDocRef.current?.id && d.typing) {
            typing.push(d.name);
          }
        });
        setTypingUsers(typing);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, `groups/${groupCode}/typing`);
      });

      // 5. Kick Watch
      const unsubKick = onSnapshot(memberDocRef.current, (snap: any) => {
        if (!snap.exists() || snap.data()?.kicked) {
          handleKicked('removed');
        }
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, memberDocRef.current?.path || 'unknown');
      });

      // 6. Voice Members
      const unsubVoice = onSnapshot(collection(db, 'groups', groupCode, 'voice_members'), (snapshot) => {
        const vMembers: string[] = [];
        snapshot.forEach((snap) => {
          if (snap.data().active) vMembers.push(snap.id);
        });
        setVoiceMembers(vMembers);
      }, (error) => {
        handleFirestoreError(error, OperationType.GET, `groups/${groupCode}/voice_members`);
      });

      return () => {
        unsubMembers();
        unsubGroup();
        unsubChat();
        unsubTyping();
        unsubKick();
        unsubVoice();
      };
    }
  }, [screen, groupCode]);

  // --- WebRTC Signaling ---
  useEffect(() => {
    if (!isVoiceActive || !groupCode || !user) return;

    const signalingUnsubs: (() => void)[] = [];

    const setupPeer = async (peerId: string, isInitiator: boolean) => {
      if (peerConnectionsRef.current[peerId]) return;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: ['stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }]
      });
      peerConnectionsRef.current[peerId] = pc;

      localStreamRef.current?.getTracks().forEach(track => {
        pc.addTrack(track, localStreamRef.current!);
      });

      pc.ontrack = (event) => {
        setRemoteStreams(prev => ({ ...prev, [peerId]: event.streams[0] }));
      };

      pc.onicecandidate = async (event) => {
        if (event.candidate && groupCode) {
          try {
            await addDoc(collection(db, 'groups', groupCode, 'signaling'), {
              type: 'candidate',
              from: user.uid,
              to: peerId,
              candidate: event.candidate.toJSON(),
              ts: serverTimestamp()
            });
          } catch (e) {
            handleFirestoreError(e, OperationType.CREATE, `groups/${groupCode}/signaling`);
          }
        }
      };

      if (isInitiator && groupCode) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await addDoc(collection(db, 'groups', groupCode, 'signaling'), {
            type: 'offer',
            from: user.uid,
            to: peerId,
            offer: { type: offer.type, sdp: offer.sdp },
            ts: serverTimestamp()
          });
        } catch (e) {
          handleFirestoreError(e, OperationType.CREATE, `groups/${groupCode}/signaling`);
        }
      }
    };

    // Listen for signaling messages
    const q = query(
      collection(db, 'groups', groupCode, 'signaling'),
      orderBy('ts', 'desc'),
      limit(50)
    );

    const unsubSignaling = onSnapshot(q, async (snapshot) => {
      for (const change of snapshot.docChanges()) {
        if (change.type === 'added') {
          const data = change.doc.data();
          if (data.to !== user.uid) continue;
          
          // Skip messages from before we joined
          if (data.ts && data.ts.toMillis() < voiceJoinTime) continue;

          let pc = peerConnectionsRef.current[data.from];
          
          if (data.type === 'offer') {
            if (!pc) await setupPeer(data.from, false);
            pc = peerConnectionsRef.current[data.from];
            await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            try {
              await addDoc(collection(db, 'groups', groupCode, 'signaling'), {
                type: 'answer',
                from: user.uid,
                to: data.from,
                answer: { type: answer.type, sdp: answer.sdp },
                ts: serverTimestamp()
              });
            } catch (e) {
              handleFirestoreError(e, OperationType.CREATE, `groups/${groupCode}/signaling`);
            }
          } else if (data.type === 'answer') {
            if (pc) await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          } else if (data.type === 'candidate') {
            if (pc) await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          }
        }
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, `groups/${groupCode}/signaling`);
    });
    signalingUnsubs.push(unsubSignaling);

    // Watch voice members to initiate connections
    voiceMembers.forEach(peerId => {
      if (peerId !== user.uid && user.uid < peerId) {
        setupPeer(peerId, true);
      }
    });

    return () => {
      signalingUnsubs.forEach(unsub => unsub());
    };
  }, [isVoiceActive, voiceMembers, groupCode, user]);

  // --- Scroll Chat ---
  useEffect(() => {
    if (activeTab === 'chat' && sidebarOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      setUnreadChat(0);
    }
  }, [chatMsgs, activeTab, sidebarOpen]);

  // --- Handlers ---
  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      console.error('Login error:', err);
      setError(err.message || 'Failed to sign in with Google');
      setLoading(false);
    }
  };

  const handleJoinOrCreate = async (code: string, isNew: boolean) => {
    if (!user) return;
    setLoading(true);
    setError(null);
    const upperCode = code.toUpperCase();

    try {
      if (!isNew) {
        const snap = await getDoc(doc(db, 'groups', upperCode));
        if (!snap.exists() || !snap.data()?.adminId) {
          setError('Group does not exist.');
          setLoading(false);
          return;
        }
      } else {
        const snap = await getDoc(doc(db, 'groups', upperCode));
        if (snap.exists() && snap.data()?.adminId) {
          setError('Group already exists.');
          setLoading(false);
          return;
        }
      }

      // Get location before joining
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setMyPos({ lat, lng });

          const mId = user.uid;
          const color = randColor();
          const mRef = doc(db, 'groups', upperCode, 'members', mId);
          memberDocRef.current = mRef;

          try {
            if (isNew) {
              await setDoc(doc(db, 'groups', upperCode), {
                adminId: mId,
                createdAt: Date.now()
              });
            }

            await setDoc(mRef, {
              name: user.displayName || 'Anonymous',
              latitude: lat,
              longitude: lng,
              lastUpdated: Date.now(),
              color,
              kicked: false,
              deviceId: user.uid,
              photoURL: user.photoURL
            });
          } catch (e) {
            handleFirestoreError(e, OperationType.WRITE, `groups/${upperCode}`);
          }

          setGroupCode(upperCode);
          setScreen('map');
          setLoading(false);
        },
        (err) => {
          setError('Location access required to join.');
          setLoading(false);
        }
      );
    } catch (err: any) {
      handleFirestoreError(err, OperationType.GET, `groups/${upperCode}`);
      setLoading(false);
    }
  };

  const handleKicked = (reason: 'removed' | 'deleted') => {
    setKickReason(reason);
    setScreen('kicked');
    cleanup();
  };

  const cleanup = async () => {
    if (isVoiceActive) {
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
      (Object.values(peerConnectionsRef.current) as RTCPeerConnection[]).forEach(pc => pc.close());
      peerConnectionsRef.current = {};
      setRemoteStreams({});
      if (user && groupCode) {
        try {
          await setDoc(doc(db, 'groups', groupCode, 'voice_members', user.uid), { active: false });
        } catch (e) {}
      }
      setIsVoiceActive(false);
    }
    if (memberDocRef.current) {
      try {
        await deleteDoc(memberDocRef.current);
      } catch (e) {
        handleFirestoreError(e, OperationType.DELETE, memberDocRef.current.path);
      }
      memberDocRef.current = null;
    }
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }
    markersRef.current = {};
    setGroupCode('');
    setMembers([]);
    setChatMsgs([]);
    setMyPos(null);
    setIsAdmin(false);
    setAdminId(null);
  };

  const handleLeave = async () => {
    setShowConfirm({
      title: 'Leave Group',
      body: 'Are you sure you want to leave the group?',
      onConfirm: async () => {
        await cleanup();
        setScreen('choice');
        setShowConfirm(null);
      }
    });
  };

  const handleDeleteGroup = async () => {
    setShowConfirm({
      title: 'Delete Group',
      body: 'This will remove all members and delete the group permanently.',
      onConfirm: async () => {
        try {
          await addDoc(collection(db, 'groups', groupCode, 'chat'), {
            system: true,
            text: '👑 Admin deleted the group.',
            ts: serverTimestamp()
          });
          await deleteDoc(doc(db, 'groups', groupCode));
          await cleanup();
          setScreen('choice');
        } catch (e) {
          handleFirestoreError(e, OperationType.WRITE, `groups/${groupCode}`);
        }
        setShowConfirm(null);
      }
    });
  };

  const handleKickMember = async (m: Member) => {
    setShowConfirm({
      title: 'Remove Member',
      body: `Remove ${m.name} from the group?`,
      onConfirm: async () => {
        try {
          await updateDoc(doc(db, 'groups', groupCode, 'members', m.id), { kicked: true });
          await addDoc(collection(db, 'groups', groupCode, 'chat'), {
            system: true,
            text: `👑 Admin removed ${m.name}.`,
            ts: serverTimestamp()
          });
        } catch (e) {
          handleFirestoreError(e, OperationType.UPDATE, `groups/${groupCode}/members/${m.id}`);
        }
        setShowConfirm(null);
      }
    });
  };

  const handleSendMessage = async (text: string) => {
    if (!text.trim() || !groupCode) return;
    try {
      await addDoc(collection(db, 'groups', groupCode, 'chat'), {
        text,
        senderId: memberDocRef.current?.id,
        senderName: myName,
        color: members.find(m => m.isMe)?.color || '#000',
        ts: serverTimestamp()
      });
      await updateDoc(doc(db, 'groups', groupCode, 'typing', memberDocRef.current?.id), { typing: false });
    } catch (e) {
      handleFirestoreError(e, OperationType.CREATE, `groups/${groupCode}/chat`);
    }
  };

  const handleTyping = async (isTyping: boolean) => {
    if (!groupCode || !memberDocRef.current) return;
    try {
      await setDoc(doc(db, 'groups', groupCode, 'typing', memberDocRef.current.id), {
        typing: isTyping,
        name: myName
      }, { merge: true });
    } catch (e) {
      handleFirestoreError(e, OperationType.WRITE, `groups/${groupCode}/typing/${memberDocRef.current.id}`);
    }
  };

  const handleVoiceMessage = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const base64 = (reader.result as string).split(',')[1];
          try {
            await addDoc(collection(db, 'groups', groupCode, 'chat'), {
              isVoice: true,
              audioUrl: `data:audio/webm;base64,${base64}`,
              duration: Math.round(audioChunksRef.current.length * 0.1),
              senderId: memberDocRef.current?.id,
              senderName: myName,
              color: members.find(m => m.isMe)?.color || '#000',
              ts: serverTimestamp()
            });
          } catch (e) {
            handleFirestoreError(e, OperationType.CREATE, `groups/${groupCode}/chat`);
          }
        };
        reader.readAsDataURL(blob);
        stream.getTracks().forEach(t => t.stop());
      };

      recorder.start();
      setIsRecording(true);
    } catch (e) {
      alert('Microphone access denied.');
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !groupCode) return;

    if (file.size > 1024 * 1024) { // 1MB limit for Firestore
      alert('Image too large. Please select an image under 1MB.');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        await addDoc(collection(db, 'groups', groupCode, 'chat'), {
          isPhoto: true,
          photoUrl: reader.result as string,
          senderId: memberDocRef.current?.id,
          senderName: myName,
          color: members.find(m => m.isMe)?.color || '#000',
          ts: serverTimestamp()
        });
      } catch (e) {
        handleFirestoreError(e, OperationType.CREATE, `groups/${groupCode}/chat`);
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleVoice = async () => {
    if (!groupCode || !user) return;

    if (isVoiceActive) {
      // Leave Voice
      setIsVoiceActive(false);
      localStreamRef.current?.getTracks().forEach(t => t.stop());
      localStreamRef.current = null;
      (Object.values(peerConnectionsRef.current) as RTCPeerConnection[]).forEach(pc => pc.close());
      peerConnectionsRef.current = {};
      setRemoteStreams({});
      try {
        await setDoc(doc(db, 'groups', groupCode, 'voice_members', user.uid), { active: false });
      } catch (e) {
        handleFirestoreError(e, OperationType.WRITE, `groups/${groupCode}/voice_members/${user.uid}`);
      }
    } else {
      // Join Voice
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        localStreamRef.current = stream;
        setVoiceJoinTime(Date.now());
        setIsVoiceActive(true);
        await setDoc(doc(db, 'groups', groupCode, 'voice_members', user.uid), { active: true });
      } catch (e: any) {
        if (e.code) {
          handleFirestoreError(e, OperationType.WRITE, `groups/${groupCode}/voice_members/${user.uid}`);
        } else {
          alert('Could not access microphone for voice chat.');
        }
      }
    }
  };

  const updateMarker = (id: string, data: Member) => {
    if (!mapRef.current || data.latitude === undefined || data.longitude === undefined) return;
    
    const icon = L.divIcon({
      className: '',
      html: `<div class="gather-marker" style="width:22px;height:22px;background:${data.color};opacity:${data.online ? 1 : 0.4}"></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 22],
      popupAnchor: [0, -25]
    });

    if (markersRef.current[id]) {
      markersRef.current[id].marker.setLatLng([data.latitude, data.longitude]).setIcon(icon);
      markersRef.current[id].data = data;
    } else {
      const marker = L.marker([data.latitude, data.longitude], { icon }).addTo(mapRef.current);
      marker.bindPopup(() => {
        const div = document.createElement('div');
        div.className = 'p-1';
        div.innerHTML = `
          <div class="font-bold" style="color:${data.color}">${data.name}${data.isMe ? ' (you)' : ''}</div>
          <div class="text-xs text-gray-500">${data.online ? '🟢 Online' : '⚪ Offline'}</div>
        `;
        return div;
      });
      markersRef.current[id] = { marker, data };
    }
  };

  // --- Render Helpers ---
  const renderHeader = () => (
    <div className="text-center mb-12">
      <div className="text-5xl text-[#2d6a4f] mb-4">◎</div>
      <h1 className="font-syne text-4xl font-extrabold tracking-tight">Gather</h1>
      <p className="text-[#8a8880] mt-2">Real-time group location sharing</p>
    </div>
  );

  // --- Main Render ---
  return (
    <ErrorBoundary>
      <div className={cn("min-h-screen transition-colors duration-300", darkMode ? "dark bg-[#0d1117]" : "bg-[#f5f4f0]")}>
        <AnimatePresence mode="wait">
        {screen === 'splash' && (
          <motion.div 
            key="splash"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="flex items-center justify-center min-h-screen"
          >
            <div className="text-center">
              <Loader2 className="w-12 h-12 animate-spin text-[#2d6a4f] mx-auto mb-4" />
              <p className="text-[#8a8880] font-medium">Initializing Gather...</p>
            </div>
          </motion.div>
        )}

        {screen === 'login' && (
          <motion.div 
            key="login"
            initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -20 }}
            className="flex items-center justify-center min-h-screen p-6"
          >
            <div className="bg-white dark:bg-[#161b22] p-10 rounded-[32px] shadow-xl border border-black/5 dark:border-white/5 w-full max-w-md text-center">
              {renderHeader()}
              <div className="space-y-6">
                <p className="text-[#8a8880]">Sign in to start gathering with friends.</p>
                <button 
                  onClick={handleGoogleLogin}
                  disabled={loading}
                  className="w-full bg-white dark:bg-[#0d1117] text-[#1a1916] dark:text-white py-4 rounded-2xl font-bold text-lg border-2 border-[#e4e2dc] dark:border-[#30363d] hover:bg-black/5 dark:hover:bg-white/5 transition-all flex items-center justify-center gap-3 shadow-sm"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : (
                    <>
                      <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" className="w-6 h-6" alt="Google" />
                      Sign in with Google
                    </>
                  )}
                </button>
                {error && <p className="text-red-500 text-sm">{error}</p>}
              </div>
            </div>
          </motion.div>
        )}

        {screen === 'choice' && (
          <motion.div 
            key="choice"
            initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 1.05 }}
            className="flex items-center justify-center min-h-screen p-6"
          >
            <div className="bg-white dark:bg-[#161b22] p-10 rounded-[32px] shadow-xl border border-black/5 dark:border-white/5 w-full max-w-md">
              <div className="text-center mb-10">
                <p className="text-[#8a8880] mb-2">Welcome, <span className="font-bold text-[#1a1916] dark:text-white">{myName}</span>!</p>
                <h2 className="font-syne text-2xl font-extrabold">What's the plan?</h2>
              </div>
              <div className="space-y-4">
                <button 
                  onClick={() => setScreen('join')}
                  className="w-full p-6 rounded-2xl border-2 border-[#e4e2dc] dark:border-[#30363d] flex items-center gap-4 hover:border-[#2d6a4f] hover:bg-[#d8f3dc]/20 transition-all group"
                >
                  <div className="w-12 h-12 bg-[#d8f3dc] dark:bg-[#0d2318] rounded-xl flex items-center justify-center text-[#2d6a4f] group-hover:scale-110 transition-transform">
                    <LinkIcon className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="font-bold">Join Group</div>
                    <div className="text-xs text-[#8a8880]">Enter a code to join friends</div>
                  </div>
                </button>
                <button 
                  onClick={() => setScreen('create')}
                  className="w-full p-6 rounded-2xl border-2 border-[#e4e2dc] dark:border-[#30363d] flex items-center gap-4 hover:border-[#2d6a4f] hover:bg-[#d8f3dc]/20 transition-all group"
                >
                  <div className="w-12 h-12 bg-[#d8f3dc] dark:bg-[#0d2318] rounded-xl flex items-center justify-center text-[#2d6a4f] group-hover:scale-110 transition-transform">
                    <Plus className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="font-bold">Create Group</div>
                    <div className="text-xs text-[#8a8880]">Start a new session as admin</div>
                  </div>
                </button>
                <button 
                  onClick={() => auth.signOut()}
                  className="w-full text-[#8a8880] text-sm underline mt-4"
                >
                  Sign Out
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {(screen === 'join' || screen === 'create') && (
          <motion.div 
            key="join-create"
            initial={{ opacity: 0, x: screen === 'join' ? 20 : -20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
            className="flex items-center justify-center min-h-screen p-6"
          >
            <div className="bg-white dark:bg-[#161b22] p-10 rounded-[32px] shadow-xl border border-black/5 dark:border-white/5 w-full max-w-md relative">
              <button 
                onClick={() => setScreen('choice')}
                className="absolute top-8 left-8 text-[#8a8880] hover:text-[#1a1916] dark:hover:text-white transition-colors"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <div className="text-center mb-10">
                <h2 className="font-syne text-3xl font-extrabold">{screen === 'join' ? 'Join Group' : 'Create Group'}</h2>
                <p className="text-[#8a8880] mt-2">{screen === 'join' ? 'Enter the code to join' : 'Start a new session'}</p>
              </div>
              <div className="space-y-6">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-widest text-[#8a8880] mb-2">Group Code</label>
                  <input 
                    type="text" 
                    value={groupCode}
                    onChange={(e) => setGroupCode(e.target.value.toUpperCase())}
                    placeholder="e.g. HIKING24"
                    className="w-full px-6 py-4 rounded-2xl border-2 border-[#e4e2dc] dark:border-[#30363d] bg-transparent focus:border-[#2d6a4f] outline-none transition-all font-mono tracking-widest"
                  />
                </div>
                {error && <p className="text-red-500 text-sm text-center">{error}</p>}
                <button 
                  disabled={loading}
                  onClick={() => handleJoinOrCreate(groupCode, screen === 'create')}
                  className="w-full bg-[#2d6a4f] text-white py-4 rounded-2xl font-bold text-lg hover:opacity-90 transition-opacity shadow-lg shadow-[#2d6a4f]/20 flex items-center justify-center gap-3"
                >
                  {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : screen === 'join' ? 'Join' : 'Create'}
                </button>
              </div>
            </div>
          </motion.div>
        )}

        {screen === 'map' && (
          <motion.div 
            key="map"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="flex flex-col h-screen overflow-hidden"
          >
            {/* Top Bar */}
            <header className="h-[52px] bg-white dark:bg-[#161b22] border-b border-black/5 dark:border-white/5 flex items-center justify-between px-4 z-[1000]">
              <div className="flex items-center gap-3">
                <div className="text-[#2d6a4f] text-xl">◎</div>
                <div className="text-xs font-bold uppercase tracking-widest text-[#8a8880]">
                  Group: <span className="text-[#1a1916] dark:text-white font-mono">{groupCode}</span>
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-1 px-2 py-0.5 bg-[#fff3e0] dark:bg-[#2a1f0a] text-[#d4821a] rounded-full text-[10px] font-bold border border-[#d4821a]/20">
                    <Crown className="w-3 h-3" /> Admin
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button 
                  onClick={toggleVoice}
                  className={cn(
                    "w-9 h-9 flex items-center justify-center rounded-xl transition-all",
                    isVoiceActive 
                      ? "bg-green-500 text-white shadow-lg shadow-green-500/20" 
                      : "hover:bg-black/5 dark:hover:bg-white/5 text-[#8a8880]"
                  )}
                  title={isVoiceActive ? "Leave Voice Chat" : "Join Voice Chat"}
                >
                  {isVoiceActive ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>
                <button 
                  onClick={() => setDarkMode(!darkMode)}
                  className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  {darkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
                </button>
                <button 
                  onClick={() => {
                    setSidebarOpen(true);
                    setActiveTab('chat');
                  }}
                  className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors relative"
                >
                  <MessageSquare className="w-5 h-5" />
                  {unreadChat > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center border-2 border-white dark:border-[#161b22]">
                      {unreadChat > 9 ? '9+' : unreadChat}
                    </span>
                  )}
                </button>
                <button 
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  className="w-9 h-9 flex items-center justify-center rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  <Menu className="w-5 h-5" />
                </button>
                <button 
                  onClick={handleLeave}
                  className="px-4 py-1.5 rounded-xl border border-red-500/30 text-red-500 text-xs font-bold hover:bg-red-500/5 transition-colors"
                >
                  Leave
                </button>
              </div>
            </header>

            <div className="flex-1 flex relative h-full">
              {/* Map */}
              <div id="map" className="flex-1 z-10 relative h-full">
                {/* Map Style Picker */}
                <div className="absolute bottom-6 left-4 z-[900] flex gap-2">
                  {(Object.keys(MAP_STYLES) as MapStyleKey[]).map((key) => (
                    <button
                      key={key}
                      onClick={() => setMapStyle(key)}
                      className={cn(
                        "px-3 py-2 rounded-xl bg-white dark:bg-[#161b22] shadow-lg border-2 transition-all flex flex-col items-center gap-1",
                        mapStyle === key ? "border-[#2d6a4f] scale-105" : "border-transparent opacity-80 hover:opacity-100"
                      )}
                    >
                      <span className="text-lg">
                        {key === 'standard' && '🗺️'}
                        {key === 'dark' && '🌑'}
                        {key === 'satellite' && '🛰️'}
                        {key === 'terrain' && '🏔️'}
                        {key === 'topo' && '📐'}
                      </span>
                      <span className="text-[8px] font-bold uppercase tracking-tighter">{key}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Sidebar */}
              <aside className={cn(
                "absolute top-0 right-0 h-full w-[300px] bg-white dark:bg-[#161b22] border-l border-black/5 dark:border-white/5 z-[500] transition-transform duration-300 flex flex-col shadow-2xl",
                !sidebarOpen && "translate-x-full"
              )}>
                <div className="flex border-b border-black/5 dark:border-white/5">
                  <button 
                    onClick={() => setActiveTab('members')}
                    className={cn("flex-1 py-4 text-xs font-bold uppercase tracking-widest transition-colors", activeTab === 'members' ? "text-[#2d6a4f] border-b-2 border-[#2d6a4f]" : "text-[#8a8880]")}
                  >
                    Members
                  </button>
                  <button 
                    onClick={() => setActiveTab('chat')}
                    className={cn("flex-1 py-4 text-xs font-bold uppercase tracking-widest transition-colors", activeTab === 'chat' ? "text-[#2d6a4f] border-b-2 border-[#2d6a4f]" : "text-[#8a8880]")}
                  >
                    Chat
                  </button>
                </div>

                <div className="flex-1 overflow-hidden flex flex-col">
                  {activeTab === 'members' ? (
                    <div className="flex-1 flex flex-col">
                      <div className="p-4 flex justify-between items-center border-b border-black/5 dark:border-white/5">
                        <span className="text-[10px] font-bold text-[#8a8880] uppercase tracking-widest">{members.filter(m => m.online).length} Online</span>
                        {isAdmin && (
                          <button 
                            onClick={handleDeleteGroup}
                            className="text-[10px] font-bold text-red-500 uppercase tracking-widest hover:underline"
                          >
                            Delete Group
                          </button>
                        )}
                      </div>
                      <div className="flex-1 overflow-y-auto p-2 space-y-1">
                        {members.sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0)).map((m) => (
                          <div 
                            key={m.id}
                            onClick={() => {
                              if (m.latitude && m.longitude) {
                                mapRef.current?.flyTo([m.latitude, m.longitude], 16);
                                markersRef.current[m.id]?.marker.openPopup();
                              }
                            }}
                            className="p-3 rounded-2xl hover:bg-black/5 dark:hover:bg-white/5 transition-colors flex items-center gap-3 cursor-pointer group"
                          >
                            <div className="relative">
                              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold" style={{ backgroundColor: m.color }}>
                                {m.name[0].toUpperCase()}
                              </div>
                              <div className={cn("absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white dark:border-[#161b22]", m.online ? "bg-green-500" : "bg-gray-400")} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="font-bold text-sm truncate">{m.name}</span>
                                {m.isMe && <span className="text-[10px] text-[#8a8880]">(you)</span>}
                                {m.id === adminId && <Crown className="w-3 h-3 text-[#d4821a]" />}
                                {voiceMembers.includes(m.id) && (
                                  <div className="flex items-center gap-1 px-1.5 py-0.5 bg-green-500/10 text-green-500 rounded-full text-[8px] font-bold border border-green-500/20 animate-pulse">
                                    <Volume2 className="w-2 h-2" /> VOICE
                                  </div>
                                )}
                              </div>
                              <div className="text-[10px] text-[#8a8880]">
                                {m.online ? 'Active now' : 'Last seen ' + (m.lastUpdated ? new Date(m.lastUpdated).toLocaleTimeString() : 'unknown')}
                              </div>
                            </div>
                            {isAdmin && !m.isMe && (
                              <button 
                                onClick={(e) => { e.stopPropagation(); handleKickMember(m); }}
                                className="opacity-0 group-hover:opacity-100 p-2 text-red-500 hover:bg-red-500/10 rounded-lg transition-all"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 flex flex-col">
                      <div className="flex-1 overflow-y-auto p-4 space-y-4">
                        {chatMsgs.length === 0 && (
                          <div className="h-full flex flex-col items-center justify-center text-[#8a8880] opacity-50">
                            <MessageSquare className="w-12 h-12 mb-2" />
                            <p className="text-sm">No messages yet</p>
                          </div>
                        )}
                        {chatMsgs.map((msg) => (
                          <div key={msg.id} className={cn("flex flex-col max-w-[85%]", msg.senderId === memberDocRef.current?.id ? "ml-auto items-end" : "mr-auto items-start")}>
                            {msg.system ? (
                              <div className="w-full text-center text-[10px] font-bold text-[#8a8880] uppercase tracking-widest py-2">
                                {msg.text}
                              </div>
                            ) : (
                              <>
                                {msg.senderId !== memberDocRef.current?.id && (
                                  <span className="text-[10px] font-bold mb-1" style={{ color: msg.color }}>{msg.senderName}</span>
                                )}
                                <div className={cn(
                                  "px-4 py-2 rounded-2xl text-sm break-words",
                                  msg.senderId === memberDocRef.current?.id 
                                    ? "bg-[#2d6a4f] text-white rounded-tr-none" 
                                    : "bg-[#f0ede8] dark:bg-[#21262d] text-[#1a1916] dark:text-white rounded-tl-none"
                                )}>
                                  {msg.isVoice ? (
                                    <div className="flex flex-col gap-2">
                                      <div className="flex items-center gap-2">
                                        <Mic className="w-4 h-4" />
                                        <span>Voice Message ({msg.duration}s)</span>
                                      </div>
                                      <audio controls className="w-full h-8">
                                        <source src={msg.audioUrl} type="audio/webm" />
                                      </audio>
                                    </div>
                                  ) : msg.isPhoto ? (
                                    <div className="flex flex-col gap-2">
                                      <img 
                                        src={msg.photoUrl} 
                                        alt="Shared photo" 
                                        className="rounded-lg max-w-full cursor-pointer hover:opacity-90 transition-opacity"
                                        onClick={() => setLightboxUrl(msg.photoUrl || null)}
                                      />
                                      {msg.caption && <p>{msg.caption}</p>}
                                    </div>
                                  ) : (
                                    msg.text
                                  )}
                                </div>
                                <span className="text-[8px] text-[#8a8880] mt-1">{fmtTime(msg.ts)}</span>
                              </>
                            )}
                          </div>
                        ))}
                        <div ref={chatEndRef} />
                      </div>
                      
                      {typingUsers.length > 0 && (
                        <div className="px-4 py-1 text-[10px] italic text-[#8a8880]">
                          {typingUsers.join(', ')} {typingUsers.length === 1 ? 'is' : 'are'} typing...
                        </div>
                      )}

                      <div className="p-4 border-t border-black/5 dark:border-white/5 bg-white dark:bg-[#161b22]">
                        <div className="flex items-end gap-2">
                          <input 
                            type="file" 
                            ref={photoInputRef} 
                            className="hidden" 
                            accept="image/*" 
                            onChange={handlePhotoUpload}
                          />
                          <button 
                            onClick={() => photoInputRef.current?.click()}
                            className="w-10 h-10 bg-[#3498db] text-white rounded-full flex items-center justify-center hover:opacity-90 transition-opacity flex-shrink-0"
                          >
                            <Camera className="w-5 h-5" />
                          </button>
                          <button 
                            onClick={handleVoiceMessage}
                            className={cn(
                              "w-10 h-10 rounded-full flex items-center justify-center transition-all flex-shrink-0",
                              isRecording ? "bg-red-500 animate-pulse text-white" : "bg-[#8e44ad] text-white hover:opacity-90"
                            )}
                          >
                            <Mic className="w-5 h-5" />
                          </button>
                          <textarea 
                            placeholder="Message..."
                            rows={1}
                            className="flex-1 bg-[#f0ede8] dark:bg-[#21262d] rounded-2xl px-4 py-2 text-sm outline-none resize-none focus:ring-2 ring-[#2d6a4f]/20"
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && !e.shiftKey) {
                                e.preventDefault();
                                handleSendMessage((e.target as HTMLTextAreaElement).value);
                                (e.target as HTMLTextAreaElement).value = '';
                              }
                            }}
                            onInput={(e) => {
                              handleTyping(true);
                              clearTimeout(typingTimeoutRef.current);
                              typingTimeoutRef.current = setTimeout(() => handleTyping(false), 2000);
                              const target = e.target as HTMLTextAreaElement;
                              target.style.height = 'auto';
                              target.style.height = Math.min(target.scrollHeight, 100) + 'px';
                            }}
                          />
                          <button 
                            onClick={() => {
                              const input = document.querySelector('textarea') as HTMLTextAreaElement;
                              handleSendMessage(input.value);
                              input.value = '';
                              input.style.height = 'auto';
                            }}
                            className="w-10 h-10 bg-[#2d6a4f] text-white rounded-full flex items-center justify-center hover:opacity-90 transition-opacity flex-shrink-0"
                          >
                            <Send className="w-5 h-5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </aside>
            </div>
          </motion.div>
        )}

        {screen === 'kicked' && (
          <motion.div 
            key="kicked"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="flex items-center justify-center min-h-screen p-6"
          >
            <div className="text-center max-w-sm">
              <div className="text-6xl mb-6">{kickReason === 'deleted' ? '💥' : '🚫'}</div>
              <h2 className="font-syne text-3xl font-extrabold mb-4">
                {kickReason === 'deleted' ? 'Group Deleted' : "You've been removed"}
              </h2>
              <p className="text-[#8a8880] mb-8">
                {kickReason === 'deleted' 
                  ? 'The admin has deleted this group session.' 
                  : 'The admin has removed you from this group.'}
              </p>
              <button 
                onClick={() => setScreen('choice')}
                className="w-full bg-[#2d6a4f] text-white py-4 rounded-2xl font-bold hover:opacity-90 transition-opacity"
              >
                Back to Start
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Lightbox */}
      <AnimatePresence>
        {lightboxUrl && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => setLightboxUrl(null)}
            className="fixed inset-0 z-[11000] bg-black/90 flex items-center justify-center p-4 cursor-pointer"
          >
            <button className="absolute top-6 right-6 text-white/50 hover:text-white transition-colors">
              <X className="w-8 h-8" />
            </button>
            <motion.img 
              initial={{ scale: 0.9 }} animate={{ scale: 1 }} exit={{ scale: 0.9 }}
              src={lightboxUrl} 
              className="max-w-full max-h-full rounded-lg shadow-2xl"
              alt="Full size"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Remote Audio Streams */}
      <div className="hidden">
        {Object.entries(remoteStreams).map(([peerId, stream]) => (
          <audio
            key={peerId}
            autoPlay
            ref={(el) => { if (el) el.srcObject = stream; }}
          />
        ))}
      </div>

      {/* Confirm Modal */}
      <AnimatePresence>
        {showConfirm && (
          <motion.div 
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[10000] flex items-center justify-center p-6 bg-black/50 backdrop-blur-sm"
          >
            <motion.div 
              initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
              className="bg-white dark:bg-[#161b22] p-8 rounded-[32px] shadow-2xl w-full max-w-sm border border-black/5 dark:border-white/5"
            >
              <AlertTriangle className="w-12 h-12 text-[#d4821a] mx-auto mb-4" />
              <h3 className="font-syne text-xl font-extrabold text-center mb-2">{showConfirm.title}</h3>
              <p className="text-[#8a8880] text-center mb-8">{showConfirm.body}</p>
              <div className="flex gap-3">
                <button 
                  onClick={() => setShowConfirm(null)}
                  className="flex-1 py-3 rounded-xl border-2 border-[#e4e2dc] dark:border-[#30363d] font-bold text-sm hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
                >
                  Cancel
                </button>
                <button 
                  onClick={showConfirm.onConfirm}
                  className="flex-1 py-3 rounded-xl bg-red-500 text-white font-bold text-sm hover:opacity-90 transition-opacity"
                >
                  Confirm
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>
      </ErrorBoundary>
  );
}
