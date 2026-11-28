// WEFT / HolographicMesh — ghost/preview volumes for planned structures and
// rebuild progress. Scanline + fresnel, deliberately faint. Used for replay
// reconstruction previews and unrealized graph additions (token:
// holographic-mesh).
Shader "Weft/HolographicMesh"
{
    Properties
    {
        _BaseColor("Base", Color) = (0.447, 0.608, 0.98, 1)
        _EmissionBoost("Emission", Range(0, 4)) = 0.8
        _Opacity("Opacity", Range(0, 1)) = 0.35
        _ScanSpeed("Scan Speed", Range(0, 4)) = 0.8
        _ScanDensity("Scan Density", Range(4, 96)) = 24
        _FresnelPower("Fresnel Power", Range(0.25, 8)) = 2.2
        _Progress("Reconstruction Progress", Range(0, 1)) = 1
        _ProgressBand("Progress Band Width", Range(0.01, 0.2)) = 0.06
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
                half _EmissionBoost, _Opacity, _ScanSpeed, _ScanDensity, _FresnelPower, _Progress, _ProgressBand;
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
                float3 positionWS : TEXCOORD2;
                float2 uv         : TEXCOORD3;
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
                output.positionWS = posIn.positionWS;
                output.uv = input.uv;
                return output;
            }

            half4 frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(input);

                half3 normalWS = normalize(input.normalWS);
                half3 viewDirWS = normalize(input.viewDirWS);
                half rim = pow(1.0 - saturate(dot(normalWS, viewDirWS)), _FresnelPower);

                float scan = frac(input.positionWS.y * _ScanDensity - _Time.y * _ScanSpeed);
                half scanline = smoothstep(0.0, 0.15, scan) * smoothstep(0.35, 0.2, scan);

                // Reconstruction progress sweep: below the band the mesh is a
                // faint ghost, above it nothing is drawn yet.
                float normalizedY = saturate(input.uv.y);
                half revealed = step(normalizedY, _Progress);
                half band = smoothstep(_Progress - _ProgressBand, _Progress, normalizedY) *
                            (1.0 - smoothstep(_Progress, _Progress + 0.01, normalizedY));

                half3 emission = _BaseColor.rgb * (_EmissionBoost * (0.25 + scanline * 0.5 + band * 1.5 + rim * 0.4));
                half alpha = _Opacity * (0.35 + rim * 0.5 + scanline * 0.2) * max(revealed, band);
                return half4(emission, saturate(alpha));
            }
            ENDHLSL
        }
    }
}
