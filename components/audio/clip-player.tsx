"use client"

import { useRef, useState } from "react"
import { PauseIcon, PlayIcon } from "lucide-react"

import { Button } from "@/components/ui/button"

/** Evenly spaced bars; the played part is the same bars in the primary color. */
const bars = (color: string) =>
  `repeating-linear-gradient(90deg, ${color} 0 3px, transparent 3px 7px)`

function format(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00"
  const whole = Math.round(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`
}

/** Plays one voiceover, with a bar track that doubles as the seek control. */
export function ClipPlayer({ src, label }: { src: string; label: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)

  const progress = duration > 0 ? (time / duration) * 100 : 0

  return (
    <div className="flex min-w-0 flex-1 items-center gap-4.5">
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <Button
        variant="secondary"
        aria-label={playing ? `Pause ${label}` : `Play ${label}`}
        onClick={() =>
          playing ? audio.current?.pause() : void audio.current?.play()
        }
        className="size-12 shrink-0 rounded-full bg-foreground text-background hover:bg-foreground/85"
      >
        {playing ? (
          <PauseIcon className="fill-current" />
        ) : (
          <PlayIcon className="fill-current" />
        )}
      </Button>
      <div className="relative h-11 min-w-0 flex-1">
        <div
          aria-hidden="true"
          className="absolute inset-0"
          style={{ backgroundImage: bars("var(--raised)") }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0"
          style={{ width: `${progress}%`, backgroundImage: bars("var(--primary)") }}
        />
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.01}
          value={time}
          aria-label={`Seek ${label}`}
          onChange={(event) => {
            if (audio.current) audio.current.currentTime = Number(event.target.value)
          }}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </div>
      <span className="w-10 shrink-0 text-xs text-muted-foreground tabular-nums">
        {format(playing || time > 0 ? time : duration)}
      </span>
    </div>
  )
}
