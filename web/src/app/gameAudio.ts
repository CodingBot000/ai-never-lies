import { useEffect, useRef } from 'react'
import type { AppSettings } from './settings'
import type { GameSessionApi } from './useGameSession'
import type { CommandResult } from '../core/commands/commandTypes'

// The score and rain are generated locally. Each scene group uses one looping buffer.
const scores = {
  inquiry: [50, 57, 62, 65, 48, 55, 60, 64, 46, 53, 60, 62, 45, 52, 57, 64],
  hearing: [45, 52, 58, 60, 46, 53, 57, 62, 41, 48, 55, 57, 40, 47, 53, 58],
  memory: [53, 60, 64, 69, 48, 55, 62, 67, 50, 57, 65, 69, 46, 53, 62, 65],
}
type Score = keyof typeof scores

function makeScore(context: AudioContext, score: Score): AudioBuffer {
  const rate = 22050
  const beat = score === 'hearing' ? 0.55 : 0.8
  const buffer = context.createBuffer(1, Math.round(rate * beat * 32), rate)
  const samples = buffer.getChannelData(0)
  function note(start: number, midi: number, duration: number, level: number) {
    const pitch = 440 * 2 ** ((midi - 69) / 12)
    const offset = Math.round(rate * beat * start)
    const length = Math.round(rate * beat * duration)
    for (let i = 0; i < length; i++) {
      const x = i / length
      const angle = i * 2 * Math.PI * pitch / rate
      const envelope = Math.min(1, x * 22) * (1 - x) ** 3
      const value = Math.sin(angle) + 0.24 * Math.sin(2.002 * angle) + 0.08 * Math.sin(3 * angle)
      const at = (offset + i) % samples.length
      samples[at] = (samples[at] ?? 0) + level * envelope * value
    }
  }
  scores[score].forEach((midi, index) => {
    note(index * 2, midi, 6, 0.17)
    if (index % 4 === 0) note(index * 2, midi - 12, 10, 0.21)
    if (index % 4 === 2) note(index * 2 + 1.5, midi + 12, 3, 0.055)
  })
  return buffer
}

function makeRain(context: AudioContext): AudioBuffer {
  const buffer = context.createBuffer(1, 22050 * 5, 22050)
  const samples = buffer.getChannelData(0)
  let low = 0
  for (let i = 0; i < samples.length; i++) {
    const noise = Math.random() * 2 - 1
    low += 0.12 * (noise - low)
    samples[i] = low + 0.18 * noise
  }
  return buffer
}

function group(scene: string): Score | null {
  if (!scene || ['s000','s010','s530','s650','s700'].includes(scene)) return null
  if (scene === 's520' || scene === 's710') return 'memory'
  return scene === 's150' || scene === 's310' || scene.startsWith('s6') ? 'hearing' : 'inquiry'
}

class GameAudio {
  private readonly context = new AudioContext()
  private readonly music = this.context.createGain()
  private readonly effects = this.context.createGain()
  private readonly weather = this.context.createGain()
  private readonly filter = this.context.createBiquadFilter()
  private readonly buffers = new Map<Score, AudioBuffer>()
  private score: AudioBufferSourceNode | null = null
  private scoreId: Score | null = null
  private rain: AudioBufferSourceNode | null = null
  private lastTick = -1
  private silent = false

  constructor() {
    this.music.connect(this.context.destination)
    this.effects.connect(this.context.destination)
    this.filter.connect(this.weather).connect(this.effects)
  }

  resume() {
    if (this.context.state !== 'running') void this.context.resume().catch(() => {})
  }

  update(scene: string, settings: AppSettings, paused: boolean) {
    this.silent = settings.muted || paused || document.hidden
    const now = this.context.currentTime
    this.music.gain.setTargetAtTime(this.silent ? 0 : settings.musicVolume / 100, now, 0.04)
    this.effects.gain.setTargetAtTime(this.silent ? 0 : settings.effectVolume / 100, now, 0.02)
    if (document.hidden || settings.muted) {
      void this.context.suspend().catch(() => {})
      return
    }
    this.resume()
    const id = group(scene)
    if (id !== this.scoreId) {
      this.score?.stop()
      this.score = null
      this.scoreId = id
      if (id) {
        const buffer = this.buffers.get(id) ?? makeScore(this.context, id)
        this.buffers.set(id, buffer)
        const source = this.context.createBufferSource()
        source.buffer = buffer
        source.loop = true
        const fade = this.context.createGain()
        fade.gain.setValueAtTime(0, this.context.currentTime)
        fade.gain.linearRampToValueAtTime(1, this.context.currentTime + 0.6)
        source.connect(fade).connect(this.music)
        source.start()
        this.score = source
      }
    }
    const wet = ['s010','s110','s220','s650'].includes(scene)
    if (wet && !this.rain) {
      this.rain = this.context.createBufferSource()
      this.rain.buffer = makeRain(this.context)
      this.rain.loop = true
      this.rain.connect(this.filter)
      this.rain.start()
    } else if (!wet && this.rain) {
      this.rain.stop()
      this.rain = null
    }
    this.filter.frequency.value = scene === 's010' ? 600 : 3600
    this.weather.gain.value = scene === 's110' ? 0.24 : 0.12
  }

  private tone(frequency: number, delay: number, length: number, level: number) {
    if (this.silent || this.context.state !== 'running') return
    const start = this.context.currentTime + delay
    const osc = this.context.createOscillator()
    const envelope = this.context.createGain()
    osc.frequency.value = frequency
    envelope.gain.setValueAtTime(0, start)
    envelope.gain.linearRampToValueAtTime(level, start + 0.012)
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length)
    osc.connect(envelope).connect(this.effects)
    osc.start(start)
    osc.stop(start + length)
  }

  seek(backward: boolean) {
    if (this.context.currentTime - this.lastTick < 0.11) return
    this.lastTick = this.context.currentTime
    this.tone(backward ? 350 : 525, 0, 0.085, 0.14)
  }

  cabinAlert() {
    this.tone(660, 0, 0.19, 0.15)
    this.tone(880, 0.17, 0.21, 0.12)
  }

  cue(result: CommandResult) {
    if (!result.changed || result.status === 'Rejected') return
    if (result.reasonCode === 'radar_match' || result.reasonCode === 'radar_restored') {
      this.tone(330, 0, 0.10, 0.16)
      this.tone(494, 0.08, 0.17, 0.13)
      if (result.reasonCode === 'radar_restored') {
        this.tone(659, 0.18, 0.45, 0.18)
        this.tone(988, 0.31, 0.55, 0.10)
      } else if (result.events.some((event) => event.kind === 'field_recovered')) this.tone(587, 0.15, 0.3, 0.13)
    }
    if (result.events.some((event) => event.kind === 'puzzle_solved' &&
      ['p04','p09','p12','p18','p19'].includes(event.id))) {
      this.tone(146.83, 0, 0.68, 0.27)
      this.tone(155.56, 0.07, 0.44, 0.14)
      this.tone(293.66, 0.2, 0.56, 0.1)
    }
  }

  close() {
    void this.context.close().catch(() => {})
  }
}

export function useGameAudio(api: GameSessionApi, settings: AppSettings) {
  const audio = useRef<GameAudio | null>(null)
  const scene = api.session?.state.currentSceneId ?? ''
  const result = api.lastResult
  const cursor = api.session?.state.dialogueCursor ?? 0
  const quiet = scene === 's650' && cursor >= 5 || scene === 's010' && cursor === 5

  useEffect(() => () => { audio.current?.close(); audio.current = null }, [])
  useEffect(() => {
    function refresh() {
      try {
        audio.current?.update(scene, settings, quiet)
      } catch {
        audio.current?.close()
        audio.current = null
      }
    }
    function activate() {
      if (settings.muted || document.hidden || typeof AudioContext === 'undefined') return
      try {
        if (!audio.current) {
          audio.current = new GameAudio()
          refresh()
        } else if (!quiet) audio.current.resume()
      } catch { /* Sound may be unavailable in this browser. */ }
    }
    refresh()
    document.addEventListener('pointerdown', activate)
    document.addEventListener('keydown', activate)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      document.removeEventListener('pointerdown', activate)
      document.removeEventListener('keydown', activate)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [settings, scene, quiet])
  useEffect(() => {
    if (result) audio.current?.cue(result)
  }, [result])
  useEffect(() => {
    if (scene === 's010' && cursor === 3 && result?.reasonCode === 'dialogue_advanced') {
      audio.current?.cabinAlert()
    }
  }, [scene, cursor, result])
  useEffect(() => {
    const last = new WeakMap<HTMLInputElement, number>()
    function seek(event: Event) {
      const input = event.target
      if (!(input instanceof HTMLInputElement) || input.type !== 'range' || input.closest('.anl-settings')) return
      const value = input.valueAsNumber
      const before = last.get(input) ?? Number(input.defaultValue)
      last.set(input, value)
      if (value !== before) audio.current?.seek(value < before)
    }
    document.addEventListener('input', seek, true)
    return () => document.removeEventListener('input', seek, true)
  }, [])
}
