// WEFT / FiberLight — the execution filament: a controlled flowing emission
// that only animates while a real event stream drives it. The flow clock is a
// uniform (_FlowSpeed x _Time), and ExecutionAnimator can freeze flow by
// setting _FlowSpeed to 0 when visualization is paused (FROZEN VIEW).
Shader "Weft/FiberLight"
{
    Properties
    {
        _BaseColor("Fiber Color", Color) = (0.396, 0.894, 0.82, 1)
        _EmissionBoost("Emission", Range(0, 6)) = 2.4
        _FlowSpeed("Flow Speed", Range(0, 4)) = 1.2
        _FlowDensity("Flow Density", Range(2, 64)) = 12
        _PulseSharpness("Pulse Sharpness", Range(1, 16)) = 6
        _FresnelPower("Fresnel Power", Range(0.25, 8)) = 3.0
        _CoreWidth("Core Width", Range(0, 1)) = 0.4
    }

    SubShader
    {
        Tags { "RenderType" = "Transparent" "Queue" = "Transparent" "RenderPipeline" = "UniversalPipeline" }

        Pass
        {
            Name "Forward"
            Tags { "LightMode" = "UniversalForward" }
            Blend SrcAlpha One
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half _EmissionBoost, _FlowSpeed, _FlowDensity, _PulseSharpness, _FresnelPower, _CoreWidth;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 normalWS   : TEXCOORD0;
                float3 viewDirWS  : TEXCOORD1;
                float2 uv         : TEXCOORD2;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            Varyings vert(Attributes input)
            {
                Varyings output;
                UNITY_SETUP_INSTANCE_ID(input);
                UNITY_TRANSFER_INSTANCE_ID(input, output);
                VertexPositionInputs posIn = GetVertexPositionInputs(input.positionOS.xyz);
                VertexNormalInputs normIn = GetVertexNormalInputs(input.normalOS, float4(0, 1, 0, 0));
                output.positionCS = posIn.positionCS;
                output.normalWS = normIn.normalWS;
                output.viewDirWS = GetWorldSpaceViewDir(posIn.positionWS);
                output.uv = input.uv;
                return output;
            }

            half4 frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(input);

                // Flowing pulses along uv.y. _FlowSpeed is driven by real
                // event state — frozen playback stops the flow entirely.
                float travel = frac(input.uv.y * _FlowDensity - _Time.y * _FlowSpeed);
                half pulse = pow(1.0 - saturate(travel), _PulseSharpness);

                half3 normalWS = normalize(input.normalWS);
                half3 viewDirWS = normalize(input.viewDirWS);
                half rim = pow(1.0 - saturate(dot(normalWS, viewDirWS)), _FresnelPower);

                // Hot core line, soft body, faint rim so the filament reads
                // from any angle without becoming a bloom blob.
                half core = saturate(1.0 - abs(input.uv.x - 0.5) * 2.0);
                core = pow(core, 1.0 + (1.0 - _CoreWidth) * 6.0);

                half3 emission = _BaseColor.rgb * (_EmissionBoost * (0.35 + pulse * 0.65 + core * 0.5)) + _BaseColor.rgb * rim * 0.3;
                half alpha = saturate(0.55 * core + pulse * 0.35 + rim * 0.2);
                return half4(emission, alpha);
            }
            ENDHLSL
        }
    }
}
