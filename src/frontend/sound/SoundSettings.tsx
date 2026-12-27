"use client";
import { useState } from "react";
import { SpeakerHigh } from "@phosphor-icons/react/dist/csr/SpeakerHigh";
import { SpeakerSlash } from "@phosphor-icons/react/dist/csr/SpeakerSlash";
import { Play } from "@phosphor-icons/react/dist/csr/Play";
import { Button } from "@/frontend/components/ui/Button";
import {
  configure,
  cues,
  groups,
  previewSound,
  useSounds,
  type Cue,
} from "./effects";

export function SoundToggle() {
  const enabled = useSounds((s) => s.settings.enabled);
  return (
    <button
      className="icon themeToggle soundToggle"
      aria-label="Sound effects"
      aria-pressed={enabled}
      title={enabled ? "Mute sound effects" : "Enable sound effects"}
      onClick={() => configure({ enabled: !enabled })}
    >
      {enabled ? <SpeakerHigh weight="fill" /> : <SpeakerSlash />}
    </button>
  );
}

export function SoundSettings({ children }: { children: React.ReactNode }) {
  const { settings, warning } = useSounds();
  const [sample, select] = useState<Cue>("genie");
  return (
    <div className="stack sounds">
      <div className="accountList soundPanel">
        <label className="soundRow">
          <b>Sound effects</b>
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => configure({ enabled: e.target.checked })}
          />
        </label>
        <label>
          <span className="between">
            Volume <b>{settings.volume}%</b>
          </span>
          <input
            aria-label="Effects volume"
            type="range"
            min="0"
            max="100"
            value={settings.volume}
            aria-valuetext={settings.volume + "%"}
            onChange={(e) => configure({ volume: e.target.valueAsNumber })}
          />
        </label>
        <fieldset>
          <legend>Sound theme</legend>
          <div className="soundThemes">
            {(["Genie", "Minimal"] as const).map((theme) => (
              <button
                key={theme}
                aria-pressed={settings.theme === theme}
                onClick={() => configure({ theme })}
              >
                {theme}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="cuePreview">
          <label>
            Preview sounds
            <select
              value={sample}
              onChange={(e) => select(e.target.value as Cue)}
            >
              {Object.entries(cues).map(([id, [, title]]) => (
                <option key={id} value={id}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={!settings.volume}
            onClick={() => previewSound(sample)}
          >
            <Play weight="fill" />
            Preview
          </Button>
        </div>
        <small>
          {!settings.volume
            ? "Increase the volume to hear a preview."
            : "Preview plays once, even when effects are muted."}
        </small>
        {warning && <small role="status">{warning}</small>}
      </div>
      <div>
        <h3>Play sounds for</h3>
        <div className="accountList soundGroups">
          {(Object.keys(groups) as (keyof typeof groups)[]).map((k) => (
            <label key={k} className="soundRow">
              {groups[k]}
              <input
                type="checkbox"
                checked={settings[k]}
                onChange={(e) => configure({ [k]: e.target.checked })}
              />
            </label>
          ))}
        </div>
      </div>
      <small>
        Saved in this browser. Spoken replies are managed separately in Language
        &amp; voice.
      </small>
      <div className="accountList soundPanel">
        {children}
        <small>
          Order notifications for this tab only. In-app updates stay on.
        </small>
      </div>
    </div>
  );
}
