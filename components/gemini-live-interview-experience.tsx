"use client"

import { LiveReliabilityReview } from "@/components/live-reliability-review"
import { newLiveReliabilityStats, markLiveResponsePending, markLiveResponseArrived, liveReliabilityReport, validLivePcmRate, safeLiveSocketMessage, shouldRecoverLiveSession } from "@/lib/gemini/live-reliability"
import { buildAdvancedVoiceReview } from "@/lib/gemini/advanced-voice-review"
import { AdvancedVoiceInterviewReview } from "@/components/advanced-voice-interview-review"
import { LivePracticePreferences } from "@/components/live-practice-preferences"
import { defaultLivePracticeSettings, normaliseLivePracticeSettings, livePracticeOpening, type LivePracticeSettings } from "@/lib/gemini/live-personalised-practice"
import { LiveInterviewWhiteboard } from "@/components/live-interview-whiteboard"
import { canDiscussVisualWorking, liveVisualWorkingPrompt } from "@/lib/gemini/live-visual-working"
import { isAcademicStageResponse, panelTurn } from "@/lib/gemini/live-interview-atmosphere"
import { mockDurations, mockInterviewStage, mockCompletionReport, type MockDuration, type MockStageId } from "@/lib/full-mock-interview"
import { buildLiveFollowUpReview } from "@/lib/gemini/live-academic-followups"
import { LiveAcademicFollowUpReview } from "@/components/live-academic-followup-review"
import { buildLiveEngagementReport, permittedLiveSupport } from "@/lib/gemini/live-adaptive-support"
import { LiveEngagementReview } from "@/components/live-engagement-review"
import { livePersonalities, livePersonalityKeys, type LivePersonality } from "@/lib/gemini/live-interview-personalities"
import { LivePersonalityHistory } from "@/components/live-personality-history"
import { buildEvidenceLinkedFeedback, extractInsightSnapshots, type EvidenceLinkedFeedback } from "@/lib/interview-feedback-intelligence"
import { interviewVoices, interviewVoiceProfiles } from "@/lib/gemini/interview-voice-profiles"
import Link from "next/link"
import { useEffect, useRef, useState } from "react"
import { ArrowLeft, Brain, CheckCircle2, Clock3, Headphones, Loader2, Mic, MicOff, RefreshCw, ShieldCheck, Sparkles, Volume2 } from "lucide-react"
import { AdvancedInterviewExperience } from "@/components/advanced-interview-experience"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import type { InterviewMode } from "@/lib/coach-suite"
import { PROGRESS_KEY, PROFILE_KEY } from "@/lib/personal-tutor"
import { tracks, type TrackId } from "@/lib/oxbridge-data"
import { subjectInterviewPathway, subjectInterviewStarter } from "@/lib/subject-interview-pathways"
import type { ReasoningFirstAssessment } from "@/lib/interview-process-assessment"
import {
  buildLiveResumePrompt,
  canSendLiveAudio,
  detectVoiceBargeIn,
  interruptedLiveTurn,
  updateLiveNoiseFloor,
  liveAudioRms,
  liveSocketErrorMessage,
  liveSpeechDetection,
  mergeLiveTranscription,
  newVoiceBargeInState,
  type InterviewVoicePace,
} from "@/lib/gemini/live-conversation-control"

type LivePhase = "lobby" | "connecting" | "live" | "review" | "reconnect"
type TranscriptTurn = { role: "candidate" | "interviewer"; text: string }
type SessionPayload = { token?: string; model?: string; voice?: string; instructions?: string; revision?: string; error?: string; code?: string }
type FeedbackAnswer = { score?: number; strengths?: string[]; improvements?: string[]; nextMove?: string; dominantTarget?: string }
type Feedback = { reasoningFirst?: ReasoningFirstAssessment; overallSummary?: string; recurringStrengths?: string[]; recurringWeaknesses?: string[]; priorityTarget?: string; nextInterviewPlan?: string[]; answers?: FeedbackAnswer[] }
type ServerMessage = {
  setupComplete?: Record<string, unknown>
  serverContent?: {
    modelTurn?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string }; text?: string }> }
    interimInputTranscription?: { text?: string }
    inputTranscription?: { text?: string }
    outputTranscription?: { text?: string }
    turnComplete?: boolean
    interrupted?: boolean
  }
  goAway?: { timeLeft?: string }
}

const LIVE_ENDPOINT = "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained"
const VOICES = interviewVoices

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}

function floatToPcm16Base64(input: Float32Array, inputRate: number) {
  const outputRate = 16000
  const ratio = inputRate / outputRate
  const outputLength = Math.max(1, Math.floor(input.length / ratio))
  const pcm = new Int16Array(outputLength)
  for (let index = 0; index < outputLength; index += 1) {
    const start = Math.floor(index * ratio)
    const end = Math.max(start + 1, Math.min(input.length, Math.floor((index + 1) * ratio)))
    let sum = 0
    for (let sample = start; sample < end; sample += 1) sum += input[sample]
    const value = Math.max(-1, Math.min(1, sum / Math.max(1, end - start)))
    pcm[index] = value < 0 ? Math.round(value * 0x8000) : Math.round(value * 0x7fff)
  }
  const bytes = new Uint8Array(pcm.buffer)
  let binary = ""
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index])
  return btoa(binary)
}

function decodePcm16(base64: string) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  const view = new DataView(bytes.buffer)
  const samples = new Float32Array(Math.floor(bytes.byteLength / 2))
  for (let index = 0; index < samples.length; index += 1) samples[index] = view.getInt16(index * 2, true) / 32768
  return samples
}


export function GeminiLiveInterviewExperience() {
  const [fallback, setFallback] = useState(false)
  const [fallbackReason, setFallbackReason] = useState("")
  const [phase, setPhase] = useState<LivePhase>("lobby")
  const [track, setTrack] = useState<TrackId>("physical")
  const [course, setCourse] = useState("Physics")
  const [practiceSettings,setPracticeSettings] = useState<LivePracticeSettings>(defaultLivePracticeSettings)
  const activePracticeSettings = normaliseLivePracticeSettings(practiceSettings,subjectInterviewPathway(course,track))
  const [persona, setPersona] = useState<LivePersonality>("Socratic")
  const [mode, setMode] = useState<InterviewMode>("Realistic")
  const [panel, setPanel] = useState(false)
  const [mockDuration,setMockDuration] = useState<MockDuration|null>(null)
  const [mockStageIndex,setMockStageIndex] = useState(0)
  const [mockVisited,setMockVisited] = useState<MockStageId[]>([])
  const lastAcademicResponseRef = useRef(0)
  const [voice, setVoice] = useState<(typeof VOICES)[number]>("Gacrux")
  const [voicePace, setVoicePace] = useState<InterviewVoicePace>("thoughtful")
  const [status, setStatus] = useState("Ready")
  const [notice, setNotice] = useState("")
  const [seconds, setSeconds] = useState(0)
  const [muted, setMuted] = useState(false)
  const [turns, setTurns] = useState<TranscriptTurn[]>([])
  const [candidateDraft, setCandidateDraft] = useState("")
  const [interviewerDraft, setInterviewerDraft] = useState("")
  const [feedback, setFeedback] = useState<Feedback | null>(null)
  const [feedbackProvider, setFeedbackProvider] = useState("")
  const [voiceFeedbackReport,setVoiceFeedbackReport]=useState<EvidenceLinkedFeedback|null>(null)
  const reviewGenerationRef=useRef(0)

  const socketRef = useRef<WebSocket | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const captureContextRef = useRef<AudioContext | null>(null)
  const captureProcessorRef = useRef<ScriptProcessorNode | null>(null)
  const playbackContextRef = useRef<AudioContext | null>(null)
  const playbackSourcesRef = useRef(new Set<AudioBufferSourceNode>())
  const playbackCursorRef = useRef(0)
  const turnsRef = useRef<TranscriptTurn[]>([])
  const candidateDraftRef = useRef("")
  const interviewerDraftRef = useRef("")
  const captureStartedRef = useRef(false)
  const setupCompleteRef = useRef(false)
  const intentionalCloseRef = useRef(false)
  const mutedRef = useRef(false)
  const startedAtRef = useRef<number | null>(null)
  const elapsedBeforeReconnectRef=useRef(0)
  const speechStateRef = useRef(newVoiceBargeInState())
  const locallyInterruptedRef = useRef(false)
  const modelTurnActiveRef = useRef(false)
  const noiseFloorRef = useRef(0.015)
  const lastSpeechActivityRef = useRef(0)
  const playbackEpochRef = useRef(0)
  const streamingBacklogWarnedRef = useRef(false)
  const reliabilityRef = useRef(newLiveReliabilityStats())
  const generationRef = useRef(0)
  const setupTimerRef = useRef<ReturnType<typeof setTimeout>|null>(null)

  const courses = tracks.find(item => item.id === track)?.courses ?? [course]
  const personaName = livePersonalities[persona].label
  const academicResponseCount = turns.filter(turn=>turn.role==="candidate" && isAcademicStageResponse(turn.text)).length
  const mockStatus = mockDuration ? mockInterviewStage({minutes:mockDuration,elapsedSeconds:seconds,candidateAnswers:academicResponseCount,previousStageIndex:mockStageIndex,holdStage:true}):null
  useEffect(()=>{
    if (phase !== "live" || !mockDuration || academicResponseCount <= lastAcademicResponseRef.current) return
    lastAcademicResponseRef.current=academicResponseCount
    const stage=mockInterviewStage({minutes:mockDuration,elapsedSeconds:seconds,candidateAnswers:academicResponseCount,previousStageIndex:mockStageIndex})
    if(stage && stage.index!==mockStageIndex){setMockStageIndex(stage.index);setMockVisited(previous=>[...new Set([...previous,stage.stage.id])])}
  },[phase,mockDuration,academicResponseCount,seconds,mockStageIndex])

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}") as { track?: TrackId; course?: string }
      if (saved.track) setTrack(saved.track)
      if (saved.course) setCourse(saved.course)
    } catch {}
  }, [])

  useEffect(() => {
    if (phase !== "live") return
    const timer = window.setInterval(() => setSeconds(Math.max(0, Math.floor((Date.now() - (startedAtRef.current || Date.now())) / 1000))), 1000)
    return () => window.clearInterval(timer)
  }, [phase])

  useEffect(() => () => cleanupLiveSession(), [])

  function chooseTrack(next: TrackId) {
    setTrack(next)
    const firstCourse = tracks.find(item => item.id === next)?.courses[0]
    if (firstCourse) setCourse(firstCourse)
  }

  function stopPlayback() {
    playbackEpochRef.current += 1
    speechStateRef.current = newVoiceBargeInState()
    for (const source of playbackSourcesRef.current) {
      try { source.stop() } catch {}
    }
    playbackSourcesRef.current.clear()
    playbackCursorRef.current = playbackContextRef.current?.currentTime || 0
  }

  async function playAudio(base64: string, mimeType?: string) {
    if (!base64 || locallyInterruptedRef.current) return
    const epoch = playbackEpochRef.current
    if (!playbackContextRef.current) playbackContextRef.current = new AudioContext()
    const context = playbackContextRef.current
    if (context.state === "suspended") await context.resume().catch(() => undefined)
    if (epoch !== playbackEpochRef.current || locallyInterruptedRef.current) return
    const samples = decodePcm16(base64)
    if (!samples.length) return
    const rate = validLivePcmRate(mimeType)
    if(rate===null || base64.length>2_000_000){reliabilityRef.current.audioErrors++;return}
    const buffer = context.createBuffer(1, samples.length, rate)
    buffer.copyToChannel(samples, 0)
    if (epoch !== playbackEpochRef.current || locallyInterruptedRef.current) return
    const source = context.createBufferSource()
    source.buffer = buffer
    source.connect(context.destination)
    const startAt = Math.max(context.currentTime + 0.02, playbackCursorRef.current)
    playbackCursorRef.current = startAt + buffer.duration
    playbackSourcesRef.current.add(source)
    source.onended = () => playbackSourcesRef.current.delete(source)
    source.start(startAt)
  }

  async function startAudioCapture(stream: MediaStream) {
    if (captureStartedRef.current) return
    const generation=generationRef.current
    const context = new AudioContext()
    try{await context.resume()}catch(error){await context.close().catch(()=>undefined);throw error}
    if(generation!==generationRef.current || streamRef.current!==stream){await context.close().catch(()=>undefined);return}
    const source = context.createMediaStreamSource(stream)
    const processor = context.createScriptProcessor(2048, 1, 1)
    const silent = context.createGain()
    silent.gain.value = 0
    source.connect(processor)
    processor.connect(silent)
    silent.connect(context.destination)
    processor.onaudioprocess = event => {
      const socket = socketRef.current
      if (!socket || !setupCompleteRef.current) return
      if (!canSendLiveAudio(socket.readyState, socket.bufferedAmount, mutedRef.current)) {
        if(socket.readyState===WebSocket.OPEN&&!mutedRef.current&&socket.bufferedAmount>=524288)reliabilityRef.current.droppedFrames++
        if (socket.readyState === WebSocket.OPEN && socket.bufferedAmount >= 524288 && !streamingBacklogWarnedRef.current) {
          streamingBacklogWarnedRef.current = true
          setNotice("Audio delivery is delayed by the connection. Some words may not reach the interviewer.")
        }
        return
      }
      streamingBacklogWarnedRef.current = false
      const channel = event.inputBuffer.getChannelData(0)
      const audible = playbackSourcesRef.current.size > 0
      const rms = liveAudioRms(channel)
      if (rms >= Math.max(0.05, noiseFloorRef.current * 3 + 0.025)) lastSpeechActivityRef.current = performance.now()
      noiseFloorRef.current = updateLiveNoiseFloor(noiseFloorRef.current, rms, audible)
      const activity = detectVoiceBargeIn(speechStateRef.current, {
        rms,
        noiseFloor: noiseFloorRef.current,
        nowMs: performance.now(),
        modelAudible: audible,
        enabled: true,
      })
      speechStateRef.current = activity.state
      if (activity.interrupt) {
        reliabilityRef.current.interruptions++
        locallyInterruptedRef.current = modelTurnActiveRef.current
        if (locallyInterruptedRef.current && interviewerDraftRef.current.trim()) {
          turnsRef.current = [...turnsRef.current, { role: "interviewer", text: interviewerDraftRef.current.trim() }]
          setTurns(turnsRef.current)
          interviewerDraftRef.current = ""
          setInterviewerDraft("")
        }
        stopPlayback()
        setStatus("Listening to your interruption…")
      }
      const data = floatToPcm16Base64(channel, context.sampleRate)
      try { socket.send(JSON.stringify({ realtimeInput: { audio: { data, mimeType: "audio/pcm;rate=16000" } } })) } catch {}
    }
    captureContextRef.current = context
    captureProcessorRef.current = processor
    captureStartedRef.current = true
    setStatus("Listening · Gemini Live")
  }

  function discussVisualWorking(summary: string) {
    const socket = socketRef.current
    if (!socket || !canDiscussVisualWorking({connected:socket.readyState===WebSocket.OPEN && setupCompleteRef.current && captureStartedRef.current,activeModel:modelTurnActiveRef.current || playbackSourcesRef.current.size>0,pendingSpeech:Boolean(candidateDraftRef.current.trim()) || (lastSpeechActivityRef.current>0 && performance.now()-lastSpeechActivityRef.current<2000),ending:intentionalCloseRef.current})) return false
    try {
      socket.send(JSON.stringify({clientContent:{turns:[{role:"user",parts:[{text:liveVisualWorkingPrompt(summary)}]}],turnComplete:true}}))
      modelTurnActiveRef.current=true
      return true
    } catch { return false }
  }

  function commitDrafts() {
    const candidate = candidateDraftRef.current.trim()
    const interviewer = interviewerDraftRef.current.trim()
    if (candidate || interviewer) {
      const additions: TranscriptTurn[] = [
        ...(candidate ? [{ role: "candidate" as const, text: candidate }] : []),
        ...(interviewer ? [{ role: "interviewer" as const, text: interviewer }] : []),
      ]
      turnsRef.current = [...turnsRef.current, ...additions]
      setTurns(turnsRef.current)
    }
    candidateDraftRef.current = ""
    interviewerDraftRef.current = ""
    setCandidateDraft("")
    setInterviewerDraft("")
  }

  function cleanupLiveSession() {
    if(startedAtRef.current!==null){elapsedBeforeReconnectRef.current=Math.max(0,Math.round((Date.now()-startedAtRef.current)/1000));startedAtRef.current=null}
    generationRef.current++
    if(setupTimerRef.current)clearTimeout(setupTimerRef.current)
    setupTimerRef.current=null
    captureProcessorRef.current?.disconnect()
    captureProcessorRef.current = null
    captureContextRef.current?.close().catch(() => undefined)
    captureContextRef.current = null
    captureStartedRef.current = false
    streamRef.current?.getTracks().forEach(trackItem => trackItem.stop())
    streamRef.current = null
    stopPlayback()
    playbackContextRef.current?.close().catch(() => undefined)
    playbackContextRef.current = null
    const socket = socketRef.current
    socketRef.current = null
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close(1000, "Interview ended")
    setupCompleteRef.current = false
  }

  function switchToFallback(reason: string) {
    intentionalCloseRef.current = true
    commitDrafts()
    cleanupLiveSession()
    setFallbackReason(reason)
    setFallback(true)
  }

  function recoverConnection(reason:string) {
    if(intentionalCloseRef.current)return
    reliabilityRef.current.disconnects++
    reliabilityRef.current.pendingResponseAt=null
    commitDrafts()
    if(!shouldRecoverLiveSession(turnsRef.current)){switchToFallback(reason);return}
    cleanupLiveSession()
    setSeconds(elapsedBeforeReconnectRef.current)
    setPhase("reconnect")
    setStatus("Connection interrupted")
    setNotice(reason+" Your transcript is preserved. Resume or save this interview.")
  }

  async function startInterview(resume=false) {
    if (phase === "connecting") return
    const restore=resume&&shouldRecoverLiveSession(turnsRef.current)
    cleanupLiveSession()
    const generation=generationRef.current
    setPhase("connecting")
    setStatus("Requesting secure Live session…")
    setNotice("")
    setFeedback(null)
    if(!restore){setTurns([]);turnsRef.current=[];setMockStageIndex(0);setMockVisited(mockDuration?["opening"]:[]);lastAcademicResponseRef.current=0;setSeconds(0);startedAtRef.current=null;elapsedBeforeReconnectRef.current=0;reliabilityRef.current=newLiveReliabilityStats()}
    candidateDraftRef.current = ""
    interviewerDraftRef.current = ""
    intentionalCloseRef.current = false
    locallyInterruptedRef.current = false
    modelTurnActiveRef.current = false
    noiseFloorRef.current = 0.015
    lastSpeechActivityRef.current = 0
    speechStateRef.current = newVoiceBargeInState()
    streamingBacklogWarnedRef.current = false
    mutedRef.current = false
    setMuted(false)

    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser does not provide microphone capture.")
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false })
      if(generation!==generationRef.current){stream.getTracks().forEach(track=>track.stop());return}
      streamRef.current = stream
      for(const track of stream.getAudioTracks())track.addEventListener("ended",()=>{if(generation===generationRef.current)recoverConnection("Microphone disconnected.")},{once:true})

      const response = await fetch("/api/realtime-session", {
        method: "POST",
        signal: AbortSignal.timeout(30000),
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ course, track, persona, mode, voice, panel, mockMinutes:mockDuration||undefined, practiceSettings:activePracticeSettings, resume:restore }),
      })
      const session = await response.json() as SessionPayload
      if(generation!==generationRef.current)return
      if (!response.ok || !session.token || !session.model || !session.instructions) throw new Error(session.error || "Gemini Live could not start.")

      setStatus("Connecting to Gemini Live…")
      const socket = new WebSocket(`${LIVE_ENDPOINT}?access_token=${encodeURIComponent(session.token)}`)
      socketRef.current = socket
      socket.binaryType="arraybuffer"
      setupTimerRef.current=setTimeout(()=>{if(socketRef.current===socket&&!setupCompleteRef.current)recoverConnection("Voice connection setup timed out.")},20000)

      socket.onopen = () => {
        if(socketRef.current!==socket)return
        socket.send(JSON.stringify({
          setup: {
            model: `models/${session.model}`,
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: session.voice || voice } } },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            realtimeInputConfig: {
              automaticActivityDetection: liveSpeechDetection(voicePace),
              activityHandling: "START_OF_ACTIVITY_INTERRUPTS",
            },
            systemInstruction: { parts: [{ text: session.instructions }] },
          },
        }))
      }

      let messageQueue=Promise.resolve()
      socket.onmessage = event => {
        messageQueue=messageQueue.then(async()=>{
        if (socketRef.current !== socket) return
        const raw=typeof event.data==="string"?event.data:event.data instanceof Blob?await event.data.text():new TextDecoder().decode(event.data)
        if(socketRef.current!==socket)return
        const decoded=safeLiveSocketMessage(raw)
        if(!decoded){reliabilityRef.current.audioErrors++;return}
        const message=decoded as ServerMessage

        if (message.setupComplete) {
          if(setupCompleteRef.current)return
          if(setupTimerRef.current)clearTimeout(setupTimerRef.current)
          setupTimerRef.current=null
          setupCompleteRef.current = true
          reliabilityRef.current.connections++
          startedAtRef.current = Date.now()-elapsedBeforeReconnectRef.current*1000
          setPhase("live")
          setStatus("Interviewer opening…")
          socket.send(JSON.stringify({
            clientContent: {
              turns: [{ role: "user", parts: [{ text: restore?buildLiveResumePrompt(course,turnsRef.current)+(mockStatus?"\nContinue the committed academic stage: "+mockStatus.stage.label:""):"Begin the practice interview now. Give a brief natural greeting. " + livePracticeOpening(activePracticeSettings,subjectInterviewStarter(course,track).prompt) }] }],
              turnComplete: true,
            },
          }))
          return
        }

        if(message.goAway)setNotice("The voice service may reconnect soon. Your transcript will be preserved.")
        const content = message.serverContent
        if (!content) return
        if (content.interrupted) {
          if (interviewerDraftRef.current.trim()) {
            turnsRef.current = [...turnsRef.current, { role: "interviewer", text: interviewerDraftRef.current.trim() }]
            setTurns(turnsRef.current)
            interviewerDraftRef.current = ""
            setInterviewerDraft("")
          }
          locallyInterruptedRef.current = true
          stopPlayback()
        }

        const interim = content.interimInputTranscription?.text?.trim()
        if (interim) {
          setCandidateDraft(interim)
          setStatus("Listening · Gemini Live")
        }
        const inputText = content.inputTranscription?.text || ""
        if (inputText) {
          markLiveResponsePending(reliabilityRef.current,performance.now())
          candidateDraftRef.current = mergeLiveTranscription(candidateDraftRef.current, inputText)
          setCandidateDraft(candidateDraftRef.current)
          setStatus("Listening · Gemini Live")
        }
        const interruption = interruptedLiveTurn(locallyInterruptedRef.current, content)
        locallyInterruptedRef.current = interruption.suppressing
        if (interruption.discardOutput) {
          if (content.turnComplete) {
            modelTurnActiveRef.current = false
            if (!captureStartedRef.current && streamRef.current) await startAudioCapture(streamRef.current)
            else setStatus(mutedRef.current ? "Microphone muted" : "Listening · Gemini Live")
          }
          return
        }
        if(content.outputTranscription?.text||content.modelTurn)markLiveResponseArrived(reliabilityRef.current,performance.now())
        if ((content.outputTranscription?.text || content.modelTurn) && !modelTurnActiveRef.current) {
          // Commit the previous candidate answer before any new interviewer audio.
          if (candidateDraftRef.current.trim()) commitDrafts()
          modelTurnActiveRef.current = true
        }
        const outputText = content.outputTranscription?.text || (content.modelTurn?.parts || []).map(part => part.text || "").join(" ")
        if (outputText) {
          interviewerDraftRef.current = mergeLiveTranscription(interviewerDraftRef.current, outputText)
          setInterviewerDraft(interviewerDraftRef.current)
          setStatus("Interviewer speaking…")
        }
        for (const part of content.modelTurn?.parts || []) {
          if (part.inlineData?.data) void playAudio(part.inlineData.data, part.inlineData.mimeType).catch(()=>{reliabilityRef.current.audioErrors++;setNotice("An audio fragment could not play; the transcript remains available.")})
        }
        if (content.turnComplete) {
          commitDrafts()
          modelTurnActiveRef.current = false
          locallyInterruptedRef.current = false
          if (!captureStartedRef.current && streamRef.current) await startAudioCapture(streamRef.current)
          else setStatus(mutedRef.current ? "Microphone muted" : "Listening · Gemini Live")
        }
        }).catch(()=>{if(socketRef.current===socket)recoverConnection("Could not process the voice stream.")})
      }

      socket.onerror = () => {
        if(socketRef.current===socket)recoverConnection("Gemini Live connection interrupted.")
      }
      socket.onclose = event => {
        if(socketRef.current===socket)recoverConnection(liveSocketErrorMessage(event.code,event.reason,!setupCompleteRef.current))
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Gemini Live could not start."
      if(generation===generationRef.current)recoverConnection(message)
    }
  }

  function toggleMute() {
    const next = !mutedRef.current
    mutedRef.current = next
    setMuted(next)
    const trackItem = streamRef.current?.getAudioTracks()[0]
    if (trackItem) trackItem.enabled = !next
    if (next && socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }))
    setStatus(next ? "Microphone muted" : "Listening · Gemini Live")
  }

  async function finishInterview() {
    if (phase !== "live" && phase !== "reconnect") return
    intentionalCloseRef.current = true
    if (socketRef.current?.readyState === WebSocket.OPEN) socketRef.current.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }))
    commitDrafts()
    const finalTurns = [...turnsRef.current]
    const reviewGeneration=++reviewGenerationRef.current
    const createdAt=new Date().toISOString(), sessionId="gemini-live-"+Date.now()
    const reviewInput={sessionId,course,source:"voice" as const,turns:finalTurns,createdAt}
    setVoiceFeedbackReport(buildEvidenceLinkedFeedback(reviewInput))
    cleanupLiveSession()
    const finalDuration=elapsedBeforeReconnectRef.current
    setSeconds(finalDuration)
    setTurns(finalTurns)
    setPhase("review")
    setStatus("Interview complete")

    const exchanges: Array<{ question: string; answer: string }> = []
    let currentQuestion = "Opening interview question"
    for (const turn of finalTurns) {
      if (turn.role === "interviewer") currentQuestion = turn.text
      else exchanges.push({ question: currentQuestion, answer: turn.text })
    }


    try {
      const saved = JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}") as Record<string, unknown> & { logs?: Array<Record<string, unknown>>; sessions?: number }
      const logs = Array.isArray(saved.logs) ? saved.logs : []
      const feedbackReport=buildEvidenceLinkedFeedback({...reviewInput,previous:extractInsightSnapshots(logs.filter(log=>log.interviewMode===mode && (log.practiceSettings as {difficulty?:number}|undefined)?.difficulty===activePracticeSettings.difficulty))})
      setVoiceFeedbackReport(feedbackReport)
      localStorage.setItem(PROGRESS_KEY, JSON.stringify({
        ...saved,
        sessions: Number(saved.sessions || 0) + 1,
        logs: [{
          id: sessionId,
          title: `Gemini Live Interview · ${course} · ${personaName}`,
          interviewCourse: course,
          practiceSettings: activePracticeSettings,
          interviewSource: "live-voice",
          interviewPersonality: persona,
          interviewMode: mode,
          engagementReport: buildLiveEngagementReport(finalTurns, mode),
          followUpReview: buildLiveFollowUpReview(finalTurns),
          interviewAnswerCount: finalTurns.filter(turn => turn.role === "candidate").length,
          feedbackReport,
          reliabilityReport:liveReliabilityReport(reliabilityRef.current),
          advancedVoiceReview:buildAdvancedVoiceReview(course,finalTurns,feedbackReport),
          date: createdAt,
          durationSeconds: finalDuration,
          mockSession: mockDuration ? mockCompletionReport({minutes:mockDuration,elapsedSeconds:finalDuration,candidateAnswers:finalTurns.filter(turn=>turn.role==="candidate"&&isAcademicStageResponse(turn.text)).length,visitedStages:mockVisited,endedBy:"student"}):null,
          provider: "gemini-live",
          transcript: finalTurns,
          events: finalTurns.map(turn => `${turn.role === "candidate" ? "Candidate" : "Interviewer"}: ${turn.text}`),
        }, ...logs].slice(0, 50),
      }))
    } catch {}

    try {
      if (exchanges.length) {
        const response = await fetch("/api/interview-feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({ course, sessionTitle: "Gemini Live interview", exchanges }),
        })
        if (response.ok) {
          const payload = await response.json() as { analysis?: Feedback; provider?: string }
          if(reviewGeneration!==reviewGenerationRef.current)return
          setFeedback(payload.analysis || null)
          setFeedbackProvider(payload.provider || "")
        }
      }
    } catch {}

  }

  function reset() {
    reviewGenerationRef.current++
    setVoiceFeedbackReport(null)
    intentionalCloseRef.current = true
    cleanupLiveSession()
    setPhase("lobby")
    setTurns([])
    turnsRef.current = []
    setCandidateDraft("")
    setInterviewerDraft("")
    candidateDraftRef.current = ""
    interviewerDraftRef.current = ""
    setFeedback(null)
    setFeedbackProvider("")
    setNotice("")
    setSeconds(0)
    mutedRef.current = false
    setMuted(false)
    setStatus("Ready")
  }

  if (fallback) {
    return <>
      <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm text-amber-950">
        <strong>Voice fallback active.</strong> {fallbackReason}
        <button type="button" className="ml-2 font-semibold underline" onClick={() => { setFallback(false); setFallbackReason(""); reset() }}>Try Gemini Live again</button>
        {turns.length > 0 && <details className="mx-auto mt-3 max-w-4xl rounded-lg border border-amber-200 bg-white p-3 text-left">
          <summary className="cursor-pointer font-semibold">Preserved voice transcript ({turns.length} turns)</summary>
          <p className="my-2 text-xs">This transcript is retained on this page during fallback; the compatible interview starts a separate session.</p>
          {turns.map((turn, index) => <p key={index} className="mt-2 text-sm"><strong>{turn.role === "candidate" ? "Candidate" : "Interviewer"}:</strong> {turn.text}</p>)}
        </details>}
      </div>
      <AdvancedInterviewExperience variant="ai" />
    </>
  }

  if (phase === "review") {
    return <main className="min-h-screen bg-slate-50 text-slate-950">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3"><Button asChild variant="ghost"><Link href="/interviews"><ArrowLeft />Interview Hub</Link></Button><Button onClick={reset}><RefreshCw />New live interview</Button></div>
        <Card className="border-[#cfe1e4]"><CardHeader><Badge className="w-fit border-0 bg-emerald-100 text-emerald-800"><CheckCircle2 className="mr-1 size-3.5" />Gemini Live complete</Badge><CardTitle className="font-serif text-3xl">Live interview review</CardTitle><CardDescription>{course} · {personaName} · {formatTime(seconds)} · transcript saved to your interview history{mockDuration && <span className="mt-1 block">{mockCompletionReport({minutes:mockDuration,elapsedSeconds:seconds,candidateAnswers:academicResponseCount,visitedStages:mockVisited})?.status}</span>}</CardDescription></CardHeader></Card>
        <LivePersonalityHistory course={course}/>
        <LiveEngagementReview report={buildLiveEngagementReport(turns, mode)}/>
        <LiveReliabilityReview report={liveReliabilityReport(reliabilityRef.current)}/>
        <LiveAcademicFollowUpReview report={buildLiveFollowUpReview(turns)}/>
        {voiceFeedbackReport&&<AdvancedVoiceInterviewReview review={buildAdvancedVoiceReview(course,turns,voiceFeedbackReport)}/>}
        {feedback && <Card><CardHeader><CardTitle>Reasoning analysis</CardTitle><CardDescription>{feedbackProvider === "gemini" ? "Gemini-reviewed practice analysis" : "Built-in practice analysis"} · not an official admissions score</CardDescription></CardHeader><CardContent className="space-y-4"><p className="text-sm leading-7 text-slate-700">{feedback.overallSummary}</p><div className="grid gap-4 md:grid-cols-2"><div className="rounded-2xl bg-emerald-50 p-4"><p className="font-semibold text-emerald-950">Recurring strengths</p>{(feedback.recurringStrengths || []).map(item => <p key={item} className="mt-2 text-sm text-emerald-900">• {item}</p>)}</div><div className="rounded-2xl bg-amber-50 p-4"><p className="font-semibold text-amber-950">Priority improvements</p>{(feedback.recurringWeaknesses || []).map(item => <p key={item} className="mt-2 text-sm text-amber-900">• {item}</p>)}</div></div>{feedback.priorityTarget && <div className="rounded-2xl border p-4"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Next priority</p><p className="mt-1 font-semibold">{feedback.priorityTarget}</p></div>}</CardContent></Card>}
        {feedback?.reasoningFirst && <Card><CardHeader><CardTitle>Reasoning-first practice assessment</CardTitle><CardDescription>Provisional transcript-based evidence; this score is not an admissions prediction or a verified subject-specialist judgement. Assessment confidence: {feedback.reasoningFirst.confidence}.</CardDescription></CardHeader><CardContent className="space-y-4"><p className="font-serif text-3xl font-bold">{feedback.reasoningFirst.total}/100</p><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{feedback.reasoningFirst.dimensions.map(item=><div key={item.key} className="rounded-xl border p-3"><p className="text-sm font-semibold">{item.label}</p><p className="mt-1 font-bold">{item.observed?`${item.score}/${item.max}`:"Not assessed"}</p></div>)}</div><p className="text-xs text-slate-600">Explicitly signalled hints are shown in the conversation review; unsignalled support may be missed, so independence cannot be verified.</p>{feedback.reasoningFirst.observations.slice(-3).map(item=><blockquote key={`${item.turn}-${item.kind}`} className="rounded-xl bg-slate-50 p-3 text-sm"><p className="font-semibold">{item.kind} · turn {item.turn}</p><p>“{item.quote}”</p></blockquote>)}{feedback.reasoningFirst.missingEvidence.map(item=><p key={item} className="text-sm text-amber-800">{item}</p>)}</CardContent></Card>}
        <Card><CardHeader><CardTitle>Interview transcript</CardTitle><CardDescription>The spoken input/output transcription from your Gemini Live session.</CardDescription></CardHeader><CardContent className="space-y-3">{turns.length ? turns.map((turn, index) => <div key={`${turn.role}-${index}`} className={`rounded-2xl p-4 ${turn.role === "interviewer" ? "bg-[#102a43] text-white" : "ml-auto max-w-4xl bg-white ring-1 ring-slate-200"}`}><p className="mb-1 text-xs font-bold uppercase tracking-wider opacity-65">{turn.role === "interviewer" ? "Interviewer" : "Candidate"}</p><p className="text-sm leading-7">{turn.text}</p></div>) : <p className="text-sm text-slate-500">No transcript was returned for this session.</p>}</CardContent></Card>
      </div>
    </main>
  }

  if(phase==="reconnect")return <main className="min-h-screen bg-slate-50 p-6"><Card className="mx-auto max-w-2xl"><CardHeader><CardTitle>Resume your interview</CardTitle><CardDescription>{notice}</CardDescription></CardHeader><CardContent className="space-y-3"><p className="text-sm">{turns.length} recorded transcript turns · {formatTime(seconds)} elapsed</p><Button onClick={()=>void startInterview(true)}>Resume voice interview</Button><Button className="ml-2" variant="outline" onClick={()=>void finishInterview()}>Save and review</Button></CardContent></Card></main>
  if (phase === "live" || phase === "connecting") {
    return <main className="min-h-screen bg-[#eef3f4] text-[#172b3a]">
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3"><Button asChild variant="ghost"><Link href="/interviews"><ArrowLeft />Interview Hub</Link></Button><div className="flex items-center gap-2"><Badge className="border-0 bg-[#102a43] text-white"><Sparkles className="mr-1 size-3.5" />Gemini Live</Badge><Badge variant="outline"><Clock3 className="mr-1 size-3.5" />{formatTime(seconds)}</Badge>{mockStatus&&<Badge variant="outline">{mockStatus.stage.label} · {formatTime(mockStatus.remainingSeconds)} left</Badge>}</div></div>
        <Card className="overflow-hidden border-[#cfe1e4] shadow-sm"><CardHeader className="bg-[#102a43] text-white"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#8dd7de]">Live academic interview</p><CardTitle className="mt-1 font-serif text-3xl text-white">{course}</CardTitle><CardDescription className="text-white/65">{personaName} · {mode}{panel ? " · two-interviewer panel" : ""}</CardDescription></div><div className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${phase === "live" ? "bg-emerald-400" : "animate-pulse bg-amber-300"}`} /><span className="text-sm text-white/80">{status}</span></div></div></CardHeader><CardContent className="p-5 sm:p-7"><div className="grid gap-5 lg:grid-cols-[1fr_280px]"><div className="min-h-[420px] space-y-3 rounded-2xl bg-slate-50 p-4 sm:p-5">{turns.map((turn, index) => <div key={`${turn.role}-${index}`} className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-6 ${turn.role === "interviewer" ? "bg-[#102a43] text-white" : "ml-auto bg-white ring-1 ring-slate-200"}`}><p className="mb-1 text-[10px] font-bold uppercase tracking-wider opacity-60">{turn.role === "interviewer" ? "Interviewer "+(panelTurn(turn.text).role??"") : "You"}</p><p>{turn.role==="interviewer"?panelTurn(turn.text).text:turn.text}</p></div>)}{candidateDraft && <div className="ml-auto max-w-[90%] rounded-2xl bg-white px-4 py-3 text-sm leading-6 ring-1 ring-[#8dd7de]"><p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#147d91]">You · live transcript</p><p>{candidateDraft}</p></div>}{interviewerDraft && <div className="max-w-[90%] rounded-2xl bg-[#102a43] px-4 py-3 text-sm leading-6 text-white"><p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#8dd7de]">Interviewer · speaking</p><p>{interviewerDraft}</p></div>}{phase === "connecting" && <div className="grid min-h-[300px] place-items-center text-center"><div><Loader2 className="mx-auto size-8 animate-spin text-[#147d91]" /><p className="mt-3 font-semibold">Preparing secure Gemini Live session</p><p className="mt-1 text-sm text-slate-500">Your long-lived Gemini key stays on the server.</p></div></div>}</div><aside className="space-y-3"><div className="rounded-2xl border bg-white p-4"><p className="text-xs font-bold uppercase tracking-wider text-slate-500">Voice controls</p><Button className="mt-3 w-full" variant={muted ? "default" : "outline"} onClick={toggleMute} disabled={phase !== "live"}>{muted ? <Mic /> : <MicOff />}{muted ? "Unmute microphone" : "Mute microphone"}</Button><Button className="mt-2 w-full" variant="destructive" onClick={finishInterview} disabled={phase !== "live"}>End interview</Button></div><div className="rounded-2xl border bg-white p-4 text-sm leading-6 text-slate-600"><div className="flex items-center gap-2 font-semibold text-slate-900"><Headphones className="size-4" />Natural conversation</div><p className="mt-2">Speak normally. Gemini uses voice activity detection, can hear your reasoning as you think aloud, and can be interrupted naturally.</p></div><div className="rounded-2xl border bg-white p-4 text-sm leading-6 text-slate-600"><div className="flex items-center gap-2 font-semibold text-slate-900"><ShieldCheck className="size-4" />Secure session</div><p className="mt-2">The browser receives only a short-lived Live token. The permanent Gemini credential is never sent to the browser.</p></div></aside></div>{notice && <p className="mt-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{notice}</p>}</CardContent></Card>
        {phase==="live" && <LiveInterviewWhiteboard course={course} onDiscuss={discussVisualWorking}/>}
      </div>
    </main>
  }

  return <main className="min-h-screen bg-[#f2f5f5] text-[#172b3a]">
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
      <div className="mb-7 flex flex-wrap items-center justify-between gap-3"><Button asChild variant="ghost"><Link href="/interviews"><ArrowLeft />Interview Hub</Link></Button><Badge className="border-0 bg-[#102a43] text-white"><Volume2 className="mr-1 size-3.5" />Gemini Live voice</Badge></div>
      <section className="grid overflow-hidden rounded-[2rem] border border-[#dbe5e7] bg-white shadow-[0_28px_80px_rgba(16,42,67,.08)] lg:grid-cols-[1.08fr_.92fr]">
        <div className="p-6 sm:p-9 lg:p-12"><div className="flex items-start gap-4"><span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#102a43] text-[#8dd7de]"><Sparkles className="size-5" /></span><div><p className="text-xs font-bold uppercase tracking-[.18em] text-[#147d91]">Gemini Live interviewer</p><h1 className="mt-1 font-serif text-3xl font-bold sm:text-4xl">Have the interview as a real spoken academic conversation.</h1></div></div><p className="mt-5 max-w-3xl text-base leading-7 text-[#667984]">The primary voice mode now connects your microphone directly to Gemini Live using a short-lived secure token. It listens continuously, responds with native audio, follows your reasoning and provides a transcript for review.</p><div className="mt-7 grid gap-3 sm:grid-cols-2">{["Native two-way voice", "Live input transcription", "Spoken interviewer output", "Natural interruption / barge-in", "Automatic compatible fallback", "Saved transcript + analysis"].map(item => <div key={item} className="rounded-xl border border-[#dbe5e7] bg-[#f8fafb] px-4 py-3 text-sm font-semibold text-[#526a75]">{item}</div>)}</div><div className="mt-8 grid gap-4 sm:grid-cols-2"><label className="space-y-1.5"><span className="text-xs font-bold uppercase tracking-wider text-[#667984]">Subject family</span><NativeSelect value={track} onChange={event => chooseTrack(event.target.value as TrackId)}>{tracks.map(item => <NativeSelectOption key={item.id} value={item.id}>{item.short}</NativeSelectOption>)}</NativeSelect></label><label className="space-y-1.5"><span className="text-xs font-bold uppercase tracking-wider text-[#667984]">Course</span><NativeSelect value={course} onChange={event => setCourse(event.target.value)}>{courses.map(item => <NativeSelectOption key={item}>{item}</NativeSelectOption>)}</NativeSelect></label><label className="space-y-1.5"><span className="text-xs font-bold uppercase tracking-wider text-[#667984]">Interview mode</span><NativeSelect value={mode} onChange={event => setMode(event.target.value as InterviewMode)}>{["Realistic", "Tutor", "No-hint", "Stress"].map(item => <NativeSelectOption key={item}>{item}</NativeSelectOption>)}</NativeSelect><span className="mt-1 block text-xs text-slate-500">Academic support cap: level {permittedLiveSupport(mode)}. Thinking time is always respected.</span></label><label className="space-y-1.5"><span className="text-xs font-bold uppercase tracking-wider text-[#667984]">Academic interviewer style</span><NativeSelect value={persona} onChange={event => setPersona(event.target.value as LivePersonality)}>{livePersonalityKeys.map(item => <NativeSelectOption key={item} value={item}>{livePersonalities[item].label}</NativeSelectOption>)}</NativeSelect><span className="mt-1 block text-xs text-slate-500">{livePersonalities[persona].level} · {livePersonalities[persona].description}</span></label><label className="space-y-1.5"><span className="text-xs font-bold uppercase tracking-wider text-[#667984]">AI interviewer voice</span><NativeSelect value={voice} onChange={event => setVoice(event.target.value as typeof voice)}>{VOICES.map(item => <NativeSelectOption key={item} value={item}>{interviewVoiceProfiles[item].label}</NativeSelectOption>)}</NativeSelect></label>
        <label className="space-y-1.5"><span className="text-xs font-bold uppercase tracking-wider text-[#667984]">Thinking time</span><NativeSelect value={voicePace} onChange={event => setVoicePace(event.target.value as InterviewVoicePace)}><NativeSelectOption value="thoughtful">Thoughtful · longer pauses</NativeSelectOption><NativeSelectOption value="balanced">Natural pace</NativeSelectOption><NativeSelectOption value="quick">Quick responses</NativeSelectOption></NativeSelect></label><button type="button" onClick={() => setPanel(value => !value)} className={`rounded-xl border px-4 py-3 text-left text-sm ${panel ? "border-[#147d91] bg-[#edf7f8]" : "bg-white"}`}><span className="font-semibold">Two academic roles</span><span className="mt-1 block text-xs text-slate-500">{panel ? "On · A/B roles, one native voice" : "Off · single interviewer"}</span></button></div><div className="mt-5 space-y-2"><label className="block text-sm font-semibold">Session length<NativeSelect value={mockDuration??"standard"} onChange={event=>setMockDuration(event.target.value==="standard"?null:Number(event.target.value) as MockDuration)}><NativeSelectOption value="standard">Flexible practice</NativeSelectOption>{mockDurations.filter(minutes=>minutes<=30).map(minutes=><NativeSelectOption key={minutes} value={String(minutes)}>{minutes}-minute mock</NativeSelectOption>)}</NativeSelect></label><p className="text-xs text-slate-600">For longer mocks or distinct panel voices, use the <Link className="underline" href="/gemini-live-next">full live interview studio</Link>.</p></div><div className="mt-5"><LivePracticePreferences course={course} track={track} settings={activePracticeSettings} onChange={setPracticeSettings}/></div><div className="mt-5"><LivePersonalityHistory course={course}/></div><div className="mt-8 flex flex-wrap gap-3"><Button size="lg" onClick={()=>void startInterview()}><Mic />Start live interview</Button><Button variant="outline" size="lg" onClick={() => switchToFallback("You selected the compatible interview mode.")}><Brain />Use compatible mode</Button></div></div>
        <aside className="bg-[#102a43] p-6 text-white sm:p-8 lg:p-10"><p className="text-xs font-bold uppercase tracking-[.18em] text-[#8dd7de]">How it behaves</p><h2 className="mt-2 font-serif text-2xl font-bold">Conversation first, not push-to-talk.</h2><div className="mt-6 space-y-4 text-sm leading-6 text-white/75"><p>Gemini opens with one academic question, listens to your spoken reasoning and makes the next challenge depend on what you actually said.</p><p>When your reasoning is strong it can deepen the problem; when a step is weak it should test that exact assumption rather than immediately reveal the answer.</p><p>If Live voice cannot connect, the page automatically switches to the existing Fellow interviewer so practice can continue.</p></div><div className="mt-7 rounded-xl bg-white/10 p-4 text-sm leading-6 text-white/75"><ShieldCheck className="mb-2 size-5 text-[#8dd7de]" />Microphone access is used for the live session. The app stores the resulting practice transcript in your local interview history for review.</div></aside>
      </section>
    </div>
  </main>
}
