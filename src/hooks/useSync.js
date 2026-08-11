import { useEffect, useRef } from "react";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  deleteDoc,
  writeBatch,
} from "firebase/firestore";
import { db } from "../firebase";
import { useStore } from "../stores/useStore";

function colPath(uid, name) {
  return ["users", uid, name];
}

function docPath(uid, group, name) {
  return ["users", uid, group, name];
}

function useSyncCol(uid, name, setter) {
  const skip = useRef(false);

  useEffect(() => {
    if (!uid) return;
    const ref = collection(db, ...colPath(uid, name));
    const off = onSnapshot(ref, (snap) => {
      if (skip.current) {
        skip.current = false;
        return;
      }
      setter(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => off();
  }, [uid, name, setter]);

  const push = async (item) => {
    if (!uid) return;
    skip.current = true;
    await setDoc(doc(db, ...colPath(uid, name), item.id), item);
  };

  const remove = async (id) => {
    if (!uid) return;
    skip.current = true;
    await deleteDoc(doc(db, ...colPath(uid, name), id));
  };

  const syncAll = async (items) => {
    if (!uid) return;
    skip.current = true;
    const batch = writeBatch(db);
    items.forEach((item) => {
      batch.set(doc(db, ...colPath(uid, name), item.id), item);
    });
    await batch.commit();
  };

  return { push, remove, syncAll };
}

function useSyncDoc(uid, group, name, setter) {
  useEffect(() => {
    if (!uid) return;
    const ref = doc(db, ...docPath(uid, group, name));
    const off = onSnapshot(ref, (snap) => {
      if (snap.exists()) setter(snap.data());
    });
    return () => off();
  }, [uid, group, name, setter]);

  const save = async (data) => {
    if (!uid) return;
    await setDoc(doc(db, ...docPath(uid, group, name)), data);
  };

  return { save };
}

export function useSync(uid) {
  const s = useStore.getState();

  const projects = useSyncCol(uid, "projects", s.setProjects);
  const tasks = useSyncCol(uid, "tasks", s.setTasks);
  const blocks = useSyncCol(uid, "blocks", s.setBlocks);
  const cards = useSyncCol(uid, "canvas", s.setCards);
  const clips = useSyncCol(uid, "clips", s.setClips);

  const settings = useSyncDoc(uid, "meta", "settings", s.setSettings);
  const notes = useSyncDoc(uid, "meta", "notes", s.setNotes);

  return { projects, tasks, blocks, cards, clips, settings, notes };
}
