"use client";
import {useEffect,useState} from "react";

const options = ["system","light","dark"] as const;
export default function ThemeSettings() {
  const [theme,setTheme] = useState<typeof options[number]>("system");
  useEffect(()=>{
    const saved = document.documentElement.dataset.theme;
    if (saved==="light" || saved==="dark") setTheme(saved);
  },[]);
  return <fieldset className="settings-group">
    <legend className="px-2 text-sm text-[var(--hint)]">Theme on this device</legend>
    {options.map(option=><label key={option} className="settings-row capitalize">
      <input type="radio" name="theme" checked={theme===option} onChange={()=>{
        setTheme(option);
        if (option==="system") delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme=option;
        try { localStorage.setItem("erika-theme",option); } catch {}
      }}/>{option}
    </label>)}
  </fieldset>;
}
