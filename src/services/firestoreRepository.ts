import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from '../firebase';
import type {
  ProjectTask,
  StudioProject,
  UserProfile,
} from '../types/studio';

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    return value;
  }
  return new Date().toISOString();
}

function sanitizeId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export const UserProfileRepository = {
  async getProfile(uid: string): Promise<UserProfile | null> {
    const safeUid = sanitizeId(uid);
    const path = `users/${safeUid}`;
    try {
      const snap = await getDoc(doc(db, 'users', safeUid));
      if (!snap.exists()) return null;
      const d = snap.data();
      let email = '';
      try {
        const privSnap = await getDoc(doc(db, 'users', safeUid, 'private', 'info'));
        if (privSnap.exists()) {
          email = String(privSnap.data().email ?? '');
        }
      } catch {
        // Private info may not exist yet
      }

      return {
        uid: String(d.uid ?? safeUid),
        displayName: String(d.displayName ?? 'Tvůrce'),
        email,
        avatarDataUrl: typeof d.avatarDataUrl === 'string' ? d.avatarDataUrl : undefined,
        preferredStyle: d.preferredStyle,
        defaultFormat: d.defaultFormat,
        language: d.language,
        themePreference: d.themePreference ?? 'system',
        createdAt: toIsoTimestamp(d.createdAt),
        updatedAt: toIsoTimestamp(d.updatedAt),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  },

  async saveProfile(
    profile: Omit<UserProfile, 'createdAt' | 'updatedAt'>,
    isNew: boolean
  ): Promise<void> {
    const safeUid = sanitizeId(profile.uid);
    const path = `users/${safeUid}`;
    const trimmedName = profile.displayName.trim().slice(0, 80) || 'Tvůrce';
    const trimmedAvatar = profile.avatarDataUrl?.slice(0, 200000);

    const payload: Record<string, unknown> = {
      uid: safeUid,
      displayName: trimmedName,
      preferredStyle: profile.preferredStyle,
      defaultFormat: profile.defaultFormat,
      language: profile.language,
      themePreference: profile.themePreference,
      updatedAt: serverTimestamp(),
    };
    if (trimmedAvatar) {
      payload.avatarDataUrl = trimmedAvatar;
    }

    try {
      if (isNew) {
        await setDoc(doc(db, 'users', safeUid), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(doc(db, 'users', safeUid), payload);
      }

      if (profile.email?.trim()) {
        const privPath = `users/${safeUid}/private/info`;
        const privRef = doc(db, 'users', safeUid, 'private', 'info');
        const existingPriv = await getDoc(privRef);
        if (!existingPriv.exists()) {
          await setDoc(privRef, {
            uid: safeUid,
            email: profile.email.trim().slice(0, 254),
            updatedAt: serverTimestamp(),
          });
        } else {
          await updateDoc(privRef, {
            email: profile.email.trim().slice(0, 254),
            updatedAt: serverTimestamp(),
          });
        }
        void privPath;
      }
    } catch (error) {
      handleFirestoreError(error, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
    }
  },
};

export const ProjectRepository = {
  subscribeUserProjects(
    uid: string,
    onData: (projects: StudioProject[]) => void
  ): Unsubscribe {
    const safeUid = sanitizeId(uid);
    const colPath = `users/${safeUid}/projects`;
    const q = query(
      collection(db, 'users', safeUid, 'projects'),
      where('ownerId', '==', safeUid),
      orderBy('updatedAt', 'desc')
    );

    return onSnapshot(
      q,
      (snapshot) => {
        const items: StudioProject[] = snapshot.docs.map((docSnap) => {
          const raw = docSnap.data();
          const dataObj = (raw.data ?? {}) as StudioProject;
          return {
            ...dataObj,
            id: String(raw.id ?? docSnap.id),
            ownerId: String(raw.ownerId ?? safeUid),
            createdAt: toIsoTimestamp(raw.createdAt),
            updatedAt: toIsoTimestamp(raw.updatedAt),
          };
        });
        onData(items);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, colPath);
      }
    );
  },

  async saveProject(uid: string, project: StudioProject): Promise<void> {
    const safeUid = sanitizeId(uid);
    const safeProjectId = sanitizeId(project.id);
    const docPath = `users/${safeUid}/projects/${safeProjectId}`;
    try {
      const ref = doc(db, 'users', safeUid, 'projects', safeProjectId);
      const existingSnap = await getDoc(ref);
      const baseData = {
        id: safeProjectId,
        ownerId: safeUid,
        title: project.title.trim().slice(0, 180) || 'Projekt EDC-VideoNexus',
        format: project.format,
        style: project.style,
        templateId: project.templateId,
        yppScore: Number(project.yppAudit?.score ?? 90),
        tokensUsed: Number(project.tokensUsed ?? 0),
        data: JSON.parse(JSON.stringify(project)),
        updatedAt: serverTimestamp(),
      };

      if (!existingSnap.exists()) {
        await setDoc(ref, {
          ...baseData,
          createdAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, baseData);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  },

  async deleteProject(uid: string, projectId: string): Promise<void> {
    const safeUid = sanitizeId(uid);
    const safeProjectId = sanitizeId(projectId);
    const docPath = `users/${safeUid}/projects/${safeProjectId}`;
    try {
      await deleteDoc(doc(db, 'users', safeUid, 'projects', safeProjectId));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    }
  },
};

export const TaskRepository = {
  async listTasks(uid: string): Promise<ProjectTask[]> {
    const safeUid = sanitizeId(uid);
    const colPath = `users/${safeUid}/tasks`;
    try {
      const q = query(
        collection(db, 'users', safeUid, 'tasks'),
        where('ownerId', '==', safeUid)
      );
      const snap = await getDocs(q);
      return snap.docs.map((docSnap) => {
        const d = docSnap.data();
        return {
          id: String(d.id ?? docSnap.id),
          ownerId: String(d.ownerId ?? safeUid),
          projectId: String(d.projectId ?? ''),
          title: String(d.title ?? ''),
          status: d.status ?? 'queued',
          createdAt: toIsoTimestamp(d.createdAt),
          updatedAt: toIsoTimestamp(d.updatedAt),
        };
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, colPath);
    }
  },

  async saveTask(uid: string, task: Omit<ProjectTask, 'createdAt' | 'updatedAt'>): Promise<void> {
    const safeUid = sanitizeId(uid);
    const safeTaskId = sanitizeId(task.id);
    const safeProjectId = sanitizeId(task.projectId);
    const docPath = `users/${safeUid}/tasks/${safeTaskId}`;
    try {
      const ref = doc(db, 'users', safeUid, 'tasks', safeTaskId);
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) {
        await setDoc(ref, {
          id: safeTaskId,
          ownerId: safeUid,
          projectId: safeProjectId,
          title: task.title.trim().slice(0, 160) || 'Úkol fronty',
          status: task.status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          title: task.title.trim().slice(0, 160) || 'Úkol fronty',
          status: task.status,
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    }
  },
};
