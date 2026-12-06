"use client"

import { useEffect, useRef, useState } from "react"
import {
  MaximizeIcon,
  MinimizeIcon,
  PauseIcon,
  PlayIcon,
  Volume2Icon,
  VolumeXIcon,
} from "lucide-react"

import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { cn } from "@/lib/utils"

function format(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00"
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`
}

const controlClass = "text-foreground hover:bg-foreground/15"

type VideoPlayerProps = {
  src: string
  /** What the video shows, for screen readers. */
  label: string
  autoPlay?: boolean
  /** Reports the video's real width over height once it is known. */
  onRatio?: (ratio: number) => void
  className?: string
}

/**
 * A video with our own controls: click to play or pause, a scrubber, mute and
 * full screen. The controls step back while it plays and the pointer is away.
 */
export function VideoPlayer({
  src,
  label,
  autoPlay = false,
  onRatio,
  className,
}: VideoPlayerProps) {
  const frame = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [time, setTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [muted, setMuted] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    const sync = () => setFullscreen(document.fullscreenElement === frame.current)
    document.addEventListener("fullscreenchange", sync)
    return () => document.removeEventListener("fullscreenchange", sync)
  }, [])

  // The video only reports the time a few times a second, which makes the
  // scrubber stutter, so read it every frame while it plays.
  useEffect(() => {
    if (!playing) return
    let request = requestAnimationFrame(function tick() {
      if (video.current) setTime(video.current.currentTime)
      request = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(request)
  }, [playing])

  function toggle() {
    const element = video.current
    if (!element) return
    if (element.paused) void element.play()
    else element.pause()
  }

  function seek(next: number) {
    if (!video.current) return
    video.current.currentTime = next
    setTime(next)
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void frame.current?.requestFullscreen()
  }

  return (
    <div
      ref={frame}
      data-paused={playing ? undefined : ""}
      className={cn(
        "group/player relative overflow-clip bg-black [&:fullscreen]:rounded-none",
        className
      )}
    >
      <video
        ref={video}
        src={src}
        autoPlay={autoPlay}
        playsInline
        muted={muted}
        aria-label={label}
        onClick={toggle}
        onLoadedMetadata={(event) => {
          const element = event.currentTarget
          setDuration(element.duration)
          if (element.videoWidth && element.videoHeight) {
            onRatio?.(element.videoWidth / element.videoHeight)
          }
        }}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        className="size-full cursor-pointer object-contain"
      />

      {!playing && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 flex size-16 -translate-1/2 items-center justify-center rounded-full bg-background/55 backdrop-blur-sm"
        >
          <PlayIcon className="size-6 translate-x-0.5 fill-current" />
        </span>
      )}

      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-1.5 bg-linear-to-b from-transparent to-black/70 px-3.5 pt-7 pb-2.5 opacity-0 transition-opacity duration-200 group-focus-within/player:opacity-100 group-hover/player:opacity-100 group-data-paused/player:opacity-100">
        <Slider
          value={[time]}
          min={0}
          max={duration || 1}
          step={0.01}
          aria-label="Seek"
          onValueChange={(value) => seek(Array.isArray(value) ? value[0] : value)}
          className="**:data-[slot=slider-track]:bg-foreground/25"
        />
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={playing ? "Pause" : "Play"}
              onClick={toggle}
              className={controlClass}
            >
              {playing ? (
                <PauseIcon className="fill-current" />
              ) : (
                <PlayIcon className="fill-current" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="icon-lg"
              aria-label={muted ? "Unmute" : "Mute"}
              aria-pressed={muted}
              onClick={() => setMuted(!muted)}
              className={controlClass}
            >
              {muted ? <VolumeXIcon /> : <Volume2Icon />}
            </Button>
            <span className="pl-1 text-xs/4 font-medium tabular-nums">
              {format(time)} / {format(duration)}
            </span>
          </div>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label={fullscreen ? "Exit full screen" : "Full screen"}
            onClick={toggleFullscreen}
            className={controlClass}
          >
            {fullscreen ? <MinimizeIcon /> : <MaximizeIcon />}
          </Button>
        </div>
      </div>
    </div>
  )
}
