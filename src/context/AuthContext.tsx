import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  auth,
  googleProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  User,
  db,
  handleFirestoreError,
  OperationType,
  sanitizeFirestoreData,
  isFirestoreQuotaError,
  isFirestoreWritesPausedForQuota,
  markFirestoreQuotaExhausted,
  clearFirestoreQuotaPaused,
  createFirestoreQuotaAbortWaiter,
} from '../lib/firebase';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  setDoc,
} from 'firebase/firestore';
import { UserProfile } from '../types';
import {
  AccessStatus,
  BOOTSTRAP_ADMIN_EMAIL,
  normalizeEmail,
  SHARED_WORKSPACE_ID,
  TeamMember,
  TeamRole,
} from '../lib/workspace';

interface AuthContextType {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  isFirebaseConnected: boolean;
  workspaceId: string;
  accessStatus: AccessStatus;
  memberRole: TeamRole | null;
  isAdmin: boolean;
  teamMembers: TeamMember[];
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateProfile: (data: Partial<UserProfile>) => Promise<void>;
  addTeamMember: (member: { email: string; name: string; role: TeamRole }) => Promise<void>;
  updateTeamMember: (
    email: string,
    patch: Partial<Pick<TeamMember, 'name' | 'role' | 'active'>>
  ) => Promise<void>;
  removeTeamMember: (email: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const LOCAL_STORAGE_PROFILE_KEY = 'meu_controle_vendas_profile';

const DEFAULT_PROFILE: UserProfile = {
  uid: 'vendedor-principal',
  displayName: 'Vendedor Externo',
  email: 'vendas@seufornecedor.com.br',
  phone: '(81) 98765-4321',
  representativeCompany: 'Seu Fornecedor',
  salesRegion: 'Polo de Confecções de Pernambuco (Caruaru / Toritama / Santa Cruz)',
  supplierName: 'Importador',
  supplierWhatsapp: '(11) 98765-4321',
  supplierContact: '',
  defaultCommission: 7.5,
  orderNotesTemplate: 'Encaminhado para faturamento e despacho junto ao Importador.',
};

function sanitizeBrandingProfile(raw: UserProfile): { profile: UserProfile; changed: boolean } {
  let changed = false;
  let supplierName = raw.supplierName;
  let supplierContact = raw.supplierContact;
  let orderNotesTemplate = raw.orderNotesTemplate;

  if (!supplierName || /global\s*imports/i.test(supplierName)) {
    supplierName = 'Importador';
    changed = true;
  }
  if (supplierContact && /hewerton/i.test(supplierContact)) {
    supplierContact = '';
    changed = true;
  }
  if (orderNotesTemplate && /global\s*imports/i.test(orderNotesTemplate)) {
    orderNotesTemplate = orderNotesTemplate.replace(/Global\s*Imports(?:\s*Brasil)?/gi, 'Importador');
    changed = true;
  }

  if (!changed) return { profile: raw, changed: false };
  return {
    profile: {
      ...raw,
      supplierName,
      supplierContact,
      orderNotesTemplate,
    },
    changed: true,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem(LOCAL_STORAGE_PROFILE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as UserProfile;
        const { profile: cleaned, changed } = sanitizeBrandingProfile(parsed);
        if (changed) {
          localStorage.setItem(LOCAL_STORAGE_PROFILE_KEY, JSON.stringify(cleaned));
        }
        return cleaned;
      } catch {
        return DEFAULT_PROFILE;
      }
    }
    return DEFAULT_PROFILE;
  });
  const [loading, setLoading] = useState(true);
  const [isFirebaseConnected, setIsFirebaseConnected] = useState(true);
  const [accessStatus, setAccessStatus] = useState<AccessStatus>('loading');
  const [memberRole, setMemberRole] = useState<TeamRole | null>(null);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);

  // Sync auth state & real-time team membership authorization
  useEffect(() => {
    let unsubMember: (() => void) | null = null;
    let unsubTeamList: (() => void) | null = null;
    let unsubCompanySettings: (() => void) | null = null;

    const cleanupListeners = () => {
      if (unsubMember) {
        unsubMember();
        unsubMember = null;
      }
      if (unsubTeamList) {
        unsubTeamList();
        unsubTeamList = null;
      }
      if (unsubCompanySettings) {
        unsubCompanySettings();
        unsubCompanySettings = null;
      }
    };

    const unsubscribeAuth = onAuthStateChanged(auth, async (currentUser) => {
      cleanupListeners();
      setUser(currentUser);

      if (!currentUser) {
        setAccessStatus('local');
        setMemberRole(null);
        setTeamMembers([]);
        if (!profile) {
          setProfile(DEFAULT_PROFILE);
        }
        setLoading(false);
        return;
      }

      setIsFirebaseConnected(true);
      setAccessStatus('loading');

      const emailKey = normalizeEmail(currentUser.email);
      const isBootstrapAdmin =
        emailKey === BOOTSTRAP_ADMIN_EMAIL && currentUser.emailVerified !== false;

      if (!emailKey || currentUser.emailVerified === false) {
        setAccessStatus('unauthorized');
        setMemberRole(null);
        setTeamMembers([]);
        setLoading(false);
        return;
      }

      // Load user personal profile
      try {
        const userDocRef = doc(db, 'users', currentUser.uid);
        const snap = await getDoc(userDocRef);
        if (snap.exists()) {
          const rawData = snap.data() as UserProfile;
          const { profile: data } = sanitizeBrandingProfile(rawData);
          setProfile(data);
          localStorage.setItem(LOCAL_STORAGE_PROFILE_KEY, JSON.stringify(data));
        } else {
          const newProfile: UserProfile = {
            uid: currentUser.uid,
            displayName: currentUser.displayName || 'Vendedor Externo',
            email: currentUser.email || '',
            phone: currentUser.phoneNumber || profile?.phone || '',
            representativeCompany: 'Seu Fornecedor',
            salesRegion: profile?.salesRegion || 'Polo de Confecções - PE',
            supplierName:
              profile?.supplierName && !/global\s*imports/i.test(profile.supplierName)
                ? profile.supplierName
                : 'Importador',
            supplierWhatsapp: profile?.supplierWhatsapp || '',
            supplierContact:
              profile?.supplierContact && !/hewerton/i.test(profile.supplierContact)
                ? profile.supplierContact
                : '',
            defaultCommission: profile?.defaultCommission || 5,
            orderNotesTemplate: profile?.orderNotesTemplate || '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          setProfile(newProfile);
          localStorage.setItem(LOCAL_STORAGE_PROFILE_KEY, JSON.stringify(newProfile));
        }
      } catch (error) {
        console.warn('Could not load user profile from Firestore:', error);
        if (!profile) {
          setProfile({
            ...DEFAULT_PROFILE,
            uid: currentUser.uid,
            displayName: currentUser.displayName || 'Vendedor Externo',
            email: currentUser.email || '',
          });
        }
      }

      // Subscribe to own membership doc for real-time team RBAC
      const memberRef = doc(db, 'equipe_membros', emailKey);
      unsubMember = onSnapshot(
        memberRef,
        async (memberSnap) => {
          const now = new Date().toISOString();

          if (isBootstrapAdmin) {
            setAccessStatus('authorized');
            setMemberRole('admin');
            setLoading(false);

            const existing = memberSnap.exists() ? (memberSnap.data() as TeamMember) : null;
            if (
              !existing ||
              existing.uid !== currentUser.uid ||
              existing.role !== 'admin' ||
              existing.active !== true
            ) {
              if (!isFirestoreWritesPausedForQuota()) {
                setDoc(
                  memberRef,
                  sanitizeFirestoreData({
                    email: emailKey,
                    name: existing?.name || currentUser.displayName || 'Administrador',
                    role: 'admin' as TeamRole,
                    active: true,
                    uid: currentUser.uid,
                    addedBy: existing?.addedBy || emailKey,
                    createdAt: existing?.createdAt || now,
                    updatedAt: now,
                    lastLoginAt: now,
                  }),
                  { merge: true }
                ).catch((err) => {
                  if (isFirestoreQuotaError(err)) markFirestoreQuotaExhausted();
                });
              }
            }
          } else if (memberSnap.exists()) {
            const memberData = memberSnap.data() as TeamMember;
            const validRole = memberData.role === 'admin' || memberData.role === 'operador';
            if (memberData.active === true && validRole) {
              setAccessStatus('authorized');
              setMemberRole(memberData.role);
              setLoading(false);

              if (
                !isFirestoreWritesPausedForQuota() &&
                (memberData.uid !== currentUser.uid || !memberData.lastLoginAt)
              ) {
                setDoc(
                  memberRef,
                  sanitizeFirestoreData({
                    uid: currentUser.uid,
                    name: memberData.name || currentUser.displayName || emailKey,
                    lastLoginAt: now,
                    updatedAt: now,
                  }),
                  { merge: true }
                ).catch((err) => {
                  if (isFirestoreQuotaError(err)) markFirestoreQuotaExhausted();
                });
              }
            } else {
              setAccessStatus('unauthorized');
              setMemberRole(null);
              setTeamMembers([]);
              setLoading(false);
            }
          } else {
            setAccessStatus('unauthorized');
            setMemberRole(null);
            setTeamMembers([]);
            setLoading(false);
          }
        },
        (error) => {
          if (isFirestoreQuotaError(error)) {
            markFirestoreQuotaExhausted();
            if (isBootstrapAdmin) {
              setAccessStatus('authorized');
              setMemberRole('admin');
            }
            setLoading(false);
            return;
          }
          if (isBootstrapAdmin) {
            setAccessStatus('authorized');
            setMemberRole('admin');
          } else {
            setAccessStatus('unauthorized');
            setMemberRole(null);
          }
          setLoading(false);
          console.warn('Erro ao verificar autorização da equipe:', error);
        }
      );
    });

    return () => {
      cleanupListeners();
      unsubscribeAuth();
    };
  }, []);

  // Subscribe to full team list when authorized (admins manage, members can view who is in team)
  useEffect(() => {
    if (!user || accessStatus !== 'authorized') {
      setTeamMembers([]);
      return;
    }

    const unsubTeam = onSnapshot(
      collection(db, 'equipe_membros'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => {
            const data = d.data() as TeamMember;
            return {
              ...data,
              email: normalizeEmail(data.email || d.id),
            };
          })
          .sort((a, b) => {
            if (a.role === 'admin' && b.role !== 'admin') return -1;
            if (a.role !== 'admin' && b.role === 'admin') return 1;
            return (a.name || a.email).localeCompare(b.name || b.email);
          });
        setTeamMembers(list);
      },
      (error) => {
        if (isFirestoreQuotaError(error)) {
          markFirestoreQuotaExhausted();
          return;
        }
        // Operadores podem não ter permissão de listagem se restrita ao admin
        console.warn('Aviso ao carregar lista da equipe:', error);
      }
    );

    // Sync shared supplier/company configuration across workspace
    const companyDocRef = doc(db, 'configuracoes', `empresa_${SHARED_WORKSPACE_ID}`);
    const unsubCompany = onSnapshot(
      companyDocRef,
      (snap) => {
        if (!snap.exists()) return;
        const shared = snap.data() as Partial<UserProfile>;
        setProfile((prev) => {
          if (!prev) return prev;
          const next: UserProfile = {
            ...prev,
            supplierName: shared.supplierName || prev.supplierName,
            supplierWhatsapp: shared.supplierWhatsapp ?? prev.supplierWhatsapp,
            supplierContact: shared.supplierContact ?? prev.supplierContact,
            orderNotesTemplate: shared.orderNotesTemplate ?? prev.orderNotesTemplate,
            pixKey: shared.pixKey ?? prev.pixKey,
            pixBeneficiary: shared.pixBeneficiary ?? prev.pixBeneficiary,
            salesRegion: shared.salesRegion || prev.salesRegion,
          };
          localStorage.setItem(LOCAL_STORAGE_PROFILE_KEY, JSON.stringify(next));
          return next;
        });
      },
      () => {
        // Ignore if not created yet
      }
    );

    return () => {
      unsubTeam();
      unsubCompany();
    };
  }, [user, accessStatus]);

  const signInWithGoogle = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      console.error('Google Sign In Error:', error);
      throw error;
    }
  };

  const signOutUser = async () => {
    try {
      await signOut(auth);
      setUser(null);
      setAccessStatus('local');
      setMemberRole(null);
      setTeamMembers([]);
    } catch (error) {
      console.error('Sign Out Error:', error);
      throw error;
    }
  };

  const updateProfile = async (data: Partial<UserProfile>) => {
    const updated: UserProfile = {
      ...(profile || DEFAULT_PROFILE),
      ...data,
      updatedAt: new Date().toISOString(),
    };
    setProfile(updated);
    localStorage.setItem(LOCAL_STORAGE_PROFILE_KEY, JSON.stringify(updated));

    if (user && !isFirestoreWritesPausedForQuota()) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let raceSettled = false;
      const quotaAbort = createFirestoreQuotaAbortWaiter();
      try {
        const userDocRef = doc(db, 'users', user.uid);
        const writes: Promise<void>[] = [
          setDoc(userDocRef, sanitizeFirestoreData(updated), { merge: true }).then(() =>
            clearFirestoreQuotaPaused()
          ),
        ];

        // Sincroniza também os dados compartilhados da empresa/fornecedor quando o usuário é admin
        if (accessStatus === 'authorized' && memberRole === 'admin') {
          const companyDocRef = doc(db, 'configuracoes', `empresa_${SHARED_WORKSPACE_ID}`);
          writes.push(
            setDoc(
              companyDocRef,
              sanitizeFirestoreData({
                userId: user.uid,
                workspaceId: SHARED_WORKSPACE_ID,
                representativeCompany: updated.representativeCompany || 'Seu Fornecedor',
                salesRegion: updated.salesRegion || '',
                supplierName: updated.supplierName || 'Importador',
                supplierWhatsapp: updated.supplierWhatsapp || '',
                supplierContact: updated.supplierContact || '',
                orderNotesTemplate: updated.orderNotesTemplate || '',
                pixKey: updated.pixKey || '',
                pixBeneficiary: updated.pixBeneficiary || '',
                updatedByEmail: normalizeEmail(user.email),
                updatedAt: updated.updatedAt,
              }),
              { merge: true }
            )
          );
        }

        const writePromise = Promise.all(writes).then(
          () => undefined,
          (err) => {
            if (isFirestoreQuotaError(err)) {
              markFirestoreQuotaExhausted();
              return;
            }
            if (!raceSettled) {
              throw err;
            }
            console.warn('Profile background write rejected after timeout:', err);
          }
        );
        await Promise.race([
          writePromise,
          quotaAbort.promise,
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, 5000);
          }),
        ]);
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          markFirestoreQuotaExhausted();
          console.warn('Firestore daily write quota exceeded; profile saved locally.');
        } else {
          handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
        }
      } finally {
        raceSettled = true;
        quotaAbort.cancel();
        if (timer) clearTimeout(timer);
      }
    }
  };

  const addTeamMember = async (member: { email: string; name: string; role: TeamRole }) => {
    if (!user || memberRole !== 'admin') {
      throw new Error('Apenas administradores podem adicionar membros na equipe.');
    }
    const emailKey = normalizeEmail(member.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailKey)) {
      throw new Error('Informe um endereço de e-mail Google válido.');
    }
    if (isFirestoreWritesPausedForQuota()) {
      throw new Error('Cota diária do Firestore atingida hoje. Tente novamente mais tarde.');
    }

    const now = new Date().toISOString();
    const payload: TeamMember = {
      email: emailKey,
      name: (member.name || '').trim() || emailKey.split('@')[0],
      role: emailKey === BOOTSTRAP_ADMIN_EMAIL ? 'admin' : member.role,
      active: true,
      addedBy: normalizeEmail(user.email),
      createdAt: now,
      updatedAt: now,
    };

    try {
      await setDoc(doc(db, 'equipe_membros', emailKey), sanitizeFirestoreData(payload), {
        merge: true,
      });
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
      }
      handleFirestoreError(err, OperationType.WRITE, `equipe_membros/${emailKey}`);
    }
  };

  const updateTeamMember = async (
    email: string,
    patch: Partial<Pick<TeamMember, 'name' | 'role' | 'active'>>
  ) => {
    if (!user || memberRole !== 'admin') {
      throw new Error('Apenas administradores podem alterar permissões da equipe.');
    }
    const emailKey = normalizeEmail(email);
    if (emailKey === BOOTSTRAP_ADMIN_EMAIL && (patch.active === false || patch.role === 'operador')) {
      throw new Error('O administrador principal não pode ser desativado ou rebaixado.');
    }
    if (isFirestoreWritesPausedForQuota()) {
      throw new Error('Cota diária do Firestore atingida hoje.');
    }

    try {
      await setDoc(
        doc(db, 'equipe_membros', emailKey),
        sanitizeFirestoreData({
          ...patch,
          updatedAt: new Date().toISOString(),
        }),
        { merge: true }
      );
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
      }
      handleFirestoreError(err, OperationType.UPDATE, `equipe_membros/${emailKey}`);
    }
  };

  const removeTeamMember = async (email: string) => {
    if (!user || memberRole !== 'admin') {
      throw new Error('Apenas administradores podem remover membros da equipe.');
    }
    const emailKey = normalizeEmail(email);
    if (emailKey === BOOTSTRAP_ADMIN_EMAIL) {
      throw new Error('O administrador principal não pode ser removido.');
    }
    if (isFirestoreWritesPausedForQuota()) {
      throw new Error('Cota diária do Firestore atingida hoje.');
    }

    try {
      await deleteDoc(doc(db, 'equipe_membros', emailKey));
    } catch (err) {
      if (isFirestoreQuotaError(err)) {
        markFirestoreQuotaExhausted();
      }
      handleFirestoreError(err, OperationType.DELETE, `equipe_membros/${emailKey}`);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        isFirebaseConnected,
        workspaceId: SHARED_WORKSPACE_ID,
        accessStatus,
        memberRole,
        isAdmin: Boolean(user && accessStatus === 'authorized' && memberRole === 'admin'),
        teamMembers,
        signInWithGoogle,
        signOutUser,
        updateProfile,
        addTeamMember,
        updateTeamMember,
        removeTeamMember,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useOptionalAuth = () => useContext(AuthContext);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
