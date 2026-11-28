// WEFT / SpatialText — depth-faded unlit shader for label backings, HUD
// strips and caption cards. NOT a TMP font shader: all text rendering uses
// TextMeshPro (TMP Essentials), tinted by the ThemeManager; this shader gives
// the text *support surfaces* the WEFT look (soft depth fade, quiet edge
// light) and keeps labels legible over busy environments.
Shader "Weft/SpatialText"
{
    Properties
    {
        _BaseColor("Base", Color) = (0.043, 0.055, 0.075, 1)
        _Opacity("Opacity", Range(0, 1)) = 0.85
        _EdgeColor("Edge", Color) = (0.396, 0.894, 0.82, 1)
        _EdgeIntensity("Edge Intensity", Range(0, 1)) = 0.3
        _DepthFade("Depth Fade (m)", Range(0, 2)) = 0.4
        _Corners("Corner Rounding", Range(0, 0.5)) = 0.12
    }

    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent" "RenderPipeline" = "UniversalPipeline" }

        Pass
        {
            Name "Forward"
            Tags { "LightMode" = "UniversalForward" }
            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half _Opacity, _EdgeIntensity, _DepthFade, _Corners;
                half4 _EdgeColor;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float2 uv         : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 screenPos  : TEXCOORD0;
                float2 uv         : TEXCOORD1;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings vert(Attributes input)
            {
                Varyings output;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_TRANSFER_INSTANCE_ID(input, output);
                VertexPositionInputs posIn = GetVertexPositionInputs(input.positionOS.xyz);
                output.positionCS = posIn.positionCS;
                output.screenPos = ComputeScreenPos(posIn.positionCS);
                output.uv = input.uv;
                return output;
            }

            half RoundedBoxMask(float2 uv, half radius)
            {
                half2 d = abs(uv - 0.5) - half2(0.5, 0.5) + radius;
                half dist = length(max(d, 0)) - radius;
                return smoothstep(0.005, -0.005, dist);
            }

            half4 frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(input);

                float2 uv = input.screenPos.xy / max(input.screenPos.w, 1e-4);
                float rawDepth = SampleSceneDepth(uv);
                float sceneEye = LinearEyeDepth(rawDepth, _ZBufferParams);
                float surfaceEye = LinearEyeDepth(input.positionCS.z, _ZBufferParams);
                half fade = saturate((sceneEye - surfaceEye) / max(_DepthFade, 1e-3));

                half box = RoundedBoxMask(input.uv, _Corners);
                half inner = RoundedBoxMask(input.uv, max(_Corners - 0.02, 0.0));
                half border = saturate(box - inner);

                half4 color = _BaseColor;
                color.a = _Opacity * box * fade;
                color.rgb += _EdgeColor.rgb * border * _EdgeIntensity;
                if (color.a < 0.004) discard;
                return color;
            }
            ENDHLSL
        }
    }
}
