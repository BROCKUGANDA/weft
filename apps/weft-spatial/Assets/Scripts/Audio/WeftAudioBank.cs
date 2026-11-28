using System;
using System.Collections.Generic;
using UnityEngine;

namespace Weft.Audio
{
    public enum WeftCue
    {
        BootStageComplete,
        BootReady,
        BootFailed,
        AgentAwaken,
        AgentSuccess,
        AgentFailed,
        FilamentFlow,
        ApprovalRequested,
        ApprovalGranted,
        EmergencyStop,
        NavigationMove,
        Selection,
        Error
    }

    /// <summary>
    /// Procedural audio bank: every cue is synthesized at runtime into small
    /// AudioClips (sine/noise/decay shaping). No external audio assets ship
    /// with the client, so the visual identity and the sound identity are both
    /// original. Every cue declares a caption — audio cues never happen
    /// without a caption (accessibility).
    /// </summary>
    public sealed class WeftAudioBank
    {
        private static WeftAudioBank _instance;
        public static WeftAudioBank Instance => _instance ??= new WeftAudioBank();

        private readonly Dictionary<WeftCue, AudioClip> _clips =
            new Dictionary<WeftCue, AudioClip>(16);

        public const int SampleRate = 22050;

        public bool Synthesized { get; private set; }

        public void Synthesize()
        {
            if (Synthesized) return;

            _clips[WeftCue.BootStageComplete] = Tone(520f, 0.09f, 0.35f, ToneShape.Soft);
            _clips[WeftCue.BootReady] = Chord(new[] { 523.25f, 659.25f, 784f }, 0.5f, 0.3f);
            _clips[WeftCue.BootFailed] = Tone(196f, 0.4f, 0.4f, ToneShape.Descending);
            _clips[WeftCue.AgentAwaken] = Sweep(300f, 720f, 0.35f, 0.3f);
            _clips[WeftCue.AgentSuccess] = Tone(880f, 0.18f, 0.3f, ToneShape.Soft);
            _clips[WeftCue.AgentFailed] = Tone(138f, 0.5f, 0.45f, ToneShape.Descending);
            _clips[WeftCue.FilamentFlow] = Noise(0.6f, 0.12f, lowPass: 0.35f);
            _clips[WeftCue.ApprovalRequested] = Chord(new[] { 440f, 554.37f }, 0.45f, 0.35f);
            _clips[WeftCue.ApprovalGranted] = Tone(1046.5f, 0.22f, 0.3f, ToneShape.Soft);
            _clips[WeftCue.EmergencyStop] = Tone(110f, 0.9f, 0.6f, ToneShape.Square);
            _clips[WeftCue.NavigationMove] = Tone(660f, 0.06f, 0.18f, ToneShape.Soft);
            _clips[WeftCue.Selection] = Tone(990f, 0.05f, 0.22f, ToneShape.Soft);
            _clips[WeftCue.Error] = Tone(233.08f, 0.3f, 0.4f, ToneShape.Square);

            Synthesized = true;
        }

        public AudioClip Get(WeftCue cue)
        {
            return _clips.TryGetValue(cue, out var clip) ? clip : null;
        }

        /// <summary>Caption text for the cue (shown by SpatialAudio).</summary>
        public static string Caption(WeftCue cue)
        {
            switch (cue)
            {
                case WeftCue.BootStageComplete: return "Boot stage complete";
                case WeftCue.BootReady: return "WEFT ready";
                case WeftCue.BootFailed: return "Boot failed — recovery available";
                case WeftCue.AgentAwaken: return "Agent awakening";
                case WeftCue.AgentSuccess: return "Agent completed";
                case WeftCue.AgentFailed: return "Agent failed";
                case WeftCue.FilamentFlow: return "Execution flowing";
                case WeftCue.ApprovalRequested: return "Approval requested";
                case WeftCue.ApprovalGranted: return "Approval granted";
                case WeftCue.EmergencyStop: return "Emergency stop engaged";
                case WeftCue.NavigationMove: return "Navigated";
                case WeftCue.Selection: return "Selected";
                case WeftCue.Error: return "Error";
                default: return string.Empty;
            }
        }

        // ------------------------------------------------------- synthesis --

        private enum ToneShape { Soft, Descending, Square }

        private static AudioClip Tone(float frequency, float seconds, float gain, ToneShape shape)
        {
            int samples = Mathf.CeilToInt(seconds * SampleRate);
            var data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)SampleRate;
                float envelope = Mathf.Min(1f, i / (0.01f * SampleRate)) * // fast attack
                                 Mathf.Exp(-t * 6f);
                float wave = shape == ToneShape.Square
                    ? Mathf.Sign(Mathf.Sin(2f * Mathf.PI * frequency * t)) * 0.6f
                    : Mathf.Sin(2f * Mathf.PI * frequency * t);
                float pitch = shape == ToneShape.Descending ? 1f - t / seconds * 0.5f : 1f;
                data[i] = wave * pitch * envelope * gain;
            }
            return ToClip("weft-tone", data);
        }

        private static AudioClip Sweep(float fromHz, float toHz, float seconds, float gain)
        {
            int samples = Mathf.CeilToInt(seconds * SampleRate);
            var data = new float[samples];
            float phase = 0f;
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)SampleRate;
                float frequency = Mathf.Lerp(fromHz, toHz, t / seconds);
                phase += 2f * Mathf.PI * frequency / SampleRate;
                float envelope = Mathf.Min(1f, t * 12f) * Mathf.Exp(-t * 4f);
                data[i] = Mathf.Sin(phase) * envelope * gain;
            }
            return ToClip("weft-sweep", data);
        }

        private static AudioClip Chord(float[] frequencies, float seconds, float gain)
        {
            int samples = Mathf.CeilToInt(seconds * SampleRate);
            var data = new float[samples];
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)SampleRate;
                float envelope = Mathf.Min(1f, t * 16f) * Mathf.Exp(-t * 3.5f);
                float sum = 0f;
                for (int f = 0; f < frequencies.Length; f++)
                {
                    sum += Mathf.Sin(2f * Mathf.PI * frequencies[f] * t) / frequencies.Length;
                }
                data[i] = sum * envelope * gain;
            }
            return ToClip("weft-chord", data);
        }

        private static AudioClip Noise(float seconds, float gain, float lowPass)
        {
            int samples = Mathf.CeilToInt(seconds * SampleRate);
            var data = new float[samples];
            var random = new System.Random(0x57E77);
            float previous = 0f;
            for (int i = 0; i < samples; i++)
            {
                float t = i / (float)SampleRate;
                float white = (float)(random.NextDouble() * 2.0 - 1.0);
                previous = Mathf.Lerp(previous, white, lowPass);
                float envelope = Mathf.Exp(-t * 2.5f) * Mathf.Min(1f, t * 20f);
                data[i] = previous * envelope * gain;
            }
            return ToClip("weft-noise", data);
        }

        private static AudioClip ToClip(string name, float[] data)
        {
            var clip = AudioClip.Create(name, data.Length, 1, SampleRate, false);
            clip.SetData(data, 0);
            return clip;
        }
    }
}
