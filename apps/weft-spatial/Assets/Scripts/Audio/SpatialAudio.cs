using System;
using System.Collections;
using UnityEngine;
using Weft.Core;
using Weft.Spatial.Layout;

namespace Weft.Audio
{
    /// <summary>
    /// Plays cues spatially at a world position, with haptics and an on-screen
    /// caption. Volume/mix respects ComfortSettings (sound slider). Cues are
    /// never silent-faked: if audio is muted the caption still appears.
    /// </summary>
    public sealed class SpatialAudio
    {
        private readonly ComfortSettings _comfort;
        private GameObject _listenerRoot;
        private AudioSource _uiSource;

        public SpatialAudio(ComfortSettings comfort)
        {
            _comfort = comfort;
        }

        public void Play(WeftCue cue, Vector3? position = null, bool haptic = true)
        {
            var clip = WeftAudioBank.Instance.Get(cue);
            if (clip == null) return;

            float volume = _comfort != null ? _comfort.SoundVolume : 1f;

            if (position.HasValue)
            {
                var host = new GameObject("WeftCue_" + cue);
                host.transform.position = position.Value;
                var source = host.AddComponent<AudioSource>();
                source.clip = clip;
                source.volume = volume;
                source.spatialBlend = 1f;   // fully spatial
                source.rolloffMode = AudioRolloffMode.Custom;
                source.minDistance = 0.5f;
                source.maxDistance = 12f;
                source.Play();
                CoroutineRunner.Instance.Run(DestroyAfter(host, clip.length));
            }
            else
            {
                if (_uiSource == null)
                {
                    _listenerRoot = new GameObject("[WeftAudioUI]");
                    _uiSource = _listenerRoot.AddComponent<AudioSource>();
                    _uiSource.spatialBlend = 0f;
                    UnityEngine.Object.DontDestroyOnLoad(_listenerRoot);
                }
                _uiSource.PlayOneShot(clip, volume);
            }

            Haptics.Pulse(cue);
            CaptionBar.Show(WeftAudioBank.Caption(cue));
        }

        private static IEnumerator DestroyAfter(GameObject host, float seconds)
        {
            yield return new WaitForSeconds(seconds + 0.05f);
            UnityEngine.Object.Destroy(host);
        }
    }
}
