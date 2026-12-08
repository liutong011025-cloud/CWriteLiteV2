'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Mic, Square } from 'lucide-react';

type SpeechResults = ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { resultIndex: number; results: SpeechResults }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type Props = {
  feedback: string;
  setFeedback: React.Dispatch<React.SetStateAction<string>>;
  submit: () => void;
  canSubmit: boolean;
};

export default function TeacherFeedbackInput({ feedback, setFeedback, submit, canSubmit }: Props) {
  const feedbackId = useId();
  const recognition = useRef<Recognition | null>(null);
  const [phase, setPhase] = useState<'idle' | 'starting' | 'listening' | 'stopping'>('idle');
  const [preview, setPreview] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => () => {
    const active = recognition.current;
    recognition.current = null;
    active?.abort();
  }, []);

  function toggleVoice() {
    if (recognition.current) {
      setPhase('stopping');
      try {
        recognition.current.stop();
      } catch {
        const active = recognition.current;
        recognition.current = null;
        active?.abort();
        setPhase('idle');
        setPreview('');
        setNotice('Voice input stopped.');
      }
      return;
    }

    const browser = window as Window & {
      SpeechRecognition?: new () => Recognition;
      webkitSpeechRecognition?: new () => Recognition;
    };
    const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setNotice('Voice input is unavailable in this browser. You can type your feedback.');
      return;
    }

    const active = new SpeechRecognition();
    recognition.current = active;
    active.lang = 'en-US';
    active.continuous = true;
    active.interimResults = true;
    let receivedText = false;

    function finish(message: string) {
      if (recognition.current !== active) return;
      recognition.current = null;
      setPhase('idle');
      setPreview('');
      setNotice(message);
    }

    active.onstart = () => {
      if (recognition.current === active) setPhase(current => current === 'stopping' ? current : 'listening');
    };
    active.onresult = ({ resultIndex, results }) => {
      if (recognition.current !== active) return;
      const finalText: string[] = [];
      const interimText: string[] = [];
      for (let i = 0; i < results.length; i++) {
        const result = results[i];
        const text = result[0].transcript.trim();
        if (!text) continue;
        if (!result.isFinal) interimText.push(text);
        else if (i >= resultIndex) finalText.push(text);
      }
      if (finalText.length) {
        receivedText = true;
        setFeedback(current => [current.trimEnd(), ...finalText].filter(Boolean).join(' '));
      }
      setPreview(interimText.join(' '));
    };
    active.onerror = ({ error }) => {
      if (error === 'not-allowed' || error === 'service-not-allowed') {
        finish('Microphone access is blocked. Allow it in your browser to use voice input.');
      } else if (error === 'no-speech') {
        finish('No speech detected. Select Voice input to try again.');
      } else {
        finish('Voice input ended. You can try again or type your feedback.');
      }
    };
    active.onend = () => finish(receivedText ? 'Voice input stopped. Review your feedback before submitting.' : 'Voice input stopped. No speech was added.');

    setNotice('');
    setPhase('starting');
    try {
      active.start();
    } catch {
      finish('Voice input could not start. Try again or type your feedback.');
    }
  }

  const isRecording = phase !== 'idle';
  const buttonText = phase === 'stopping' ? 'Finishing…' : isRecording ? 'Stop recording' : 'Voice input';
  const status = {
    idle: notice,
    starting: 'Starting the microphone…',
    listening: 'Listening… Choose Stop recording when you’re done.',
    stopping: 'Finishing your transcription…',
  }[phase];

  return (
    <>
      <label htmlFor={feedbackId}>Feedback</label>
      <textarea id={feedbackId} value={feedback} onChange={event => setFeedback(event.target.value)} placeholder="Write your feedback…"/>
      <div className="teacher-actions">
        <button type="button" className="teacher-voice-button" aria-pressed={isRecording} disabled={phase === 'stopping'} onClick={toggleVoice}>
          {isRecording ? <Square size={15} aria-hidden="true"/> : <Mic size={16} aria-hidden="true"/>}
          {buttonText}
        </button>
        <button type="button" disabled={!canSubmit || isRecording} onClick={submit}>Submit feedback</button>
      </div>
      <div className="teacher-voice-status" role="status">{status}</div>
      {preview && <p className="teacher-voice-preview">{preview}</p>}
    </>
  );
}
