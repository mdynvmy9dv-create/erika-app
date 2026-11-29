"use client";
import { useEffect, useState } from "react";
import type { CompanionProfile } from "@/lib/companion-profile";

const fields = [
  { key: "identity", label: "Identity and background", maxLength: 1000 },
  { key: "relationships", label: "Relationships", maxLength: 1200 },
  { key: "interests", label: "Personality and interests", maxLength: 1000 },
] as const;

export default function CompanionProfileSettings() {
  const [profile, setProfile] = useState<CompanionProfile>();
  const [status, setStatus] = useState("Loading profile…");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/admin/profile", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw Error();
        setProfile(await response.json());
        setStatus("");
      })
      .catch(() => { if (!controller.signal.aborted) setStatus("Could not load Erika’s profile."); });
    return () => controller.abort();
  }, []);
  return <section className="mt-10">
    <h2 className="text-2xl font-semibold">Erika’s profile</h2>
    {profile && <form className="grid gap-3 py-4" onSubmit={async event => {
      event.preventDefault();
      setSaving(true);
      try {
        const response = await fetch("/api/admin/profile", {
          method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile),
        });
        if (!response.ok) throw Error();
        setProfile(await response.json());
        setStatus("Profile saved.");
      } catch {
        setStatus("Could not save Erika’s profile.");
      } finally {
        setSaving(false);
      }
    }}>
      {fields.map(({ key, label, maxLength }) => <label className="grid gap-1" key={key}>{label}
        <textarea className="rounded border border-neutral-700 bg-neutral-900 p-2" rows={3}
          required maxLength={maxLength} value={profile[key]} disabled={saving}
          onChange={event => { setProfile({ ...profile, [key]: event.target.value }); setStatus(""); }} />
      </label>)}
      <div><button className="rounded bg-white px-4 py-2 text-black" disabled={saving}>Save profile</button></div>
    </form>}
    <p role="status">{status}</p>
  </section>;
}
