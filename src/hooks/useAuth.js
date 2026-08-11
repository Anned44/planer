import { useEffect } from "react";
import { initAuth } from "../firebase";
import { useStore } from "../stores/useStore";

export function useAuth() {
  const setUser = useStore((s) => s.setUser);
  const user = useStore((s) => s.user);
  useEffect(() => {
    initAuth().then((u) => setUser({ uid: u.uid, isAnonymous: u.isAnonymous }));
  }, []);
  return user;
}
