// WEFT / WarningFracture — failure state surfaces. A procedural crack pattern
// with controlled emission; vertex displacement is subtle and driven by
// _FractureAmount so failure fractures never tear geometry (token:
// warning-fracture).
Shader "Weft/WarningFracture"
{
    Properties
    {
        _BaseColor("Base", Color) = (0.894, 0.341, 0.298, 1)
        _EmissionBoost("Emission", Range(0, 4)) = 1.2
        _Opacity("Opacity", Range(0, 1)) = 0.9
        _Roughness("Roughness", Range(0, 1)) = 0.7
        _FractureAmount("Fracture Amount", Range(0, 1)) = 0.5
        _CrackDensity("Crack Density", Range(2, 64)) = 14
        _PulseSpeed("Pulse Speed", Range(0, 4)) = 1.0
        _FresnelPower("Fresnel Power", Range(0.25, 8)) = 3.0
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

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half _EmissionBoost, _Opacity, _Roughness, _FractureAmount, _CrackDensity, _PulseSpeed, _FresnelPower;
            CBUFFER_END

            // Cheap hash — deterministic, no textures.
            float WeftHash(float2 p)
            {
                float3 p3 = frac(float3(p.xyx) * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return frac((p3.x + p3.y) * p3.z);
            }

            float WeftNoise(float2 p)
            {
                float2 i = floor(p);
                float2 f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                float a = WeftHash(i);
                float b = WeftHash(i + float2(1, 0));
                float c = WeftHash(i + float2(0, 1));
                float d = WeftHash(i + float2(1, 1));
                return lerp(lerp(a, b, f.x), lerp(c, d, f.x), f.y);
            }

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

                // Subtle shard separation along the normal.
                float shard = WeftNoise(input.uv * _CrackDensity * 2.0);
                posIn.positionWS += normIn.normalWS * shard * _FractureAmount * 0.05;

                output.positionCS = TransformWorldToHClip(posIn.positionWS);
                output.normalWS = normIn.normalWS;
                output.viewDirWS = GetWorldSpaceViewDir(posIn.positionWS);
                output.uv = input.uv;
                return output;
            }

            half4 frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(input);

                // Cracks: thin ridges of the noise field (1 - |2n-1| minima).
                float n = WeftNoise(input.uv * _CrackDensity);
                float crack = 1.0 - saturate(abs(n * 2.0 - 1.0) * 6.0);
                crack = pow(saturate(crack), 2.0);

                float pulse = 0.75 + 0.25 * sin(_Time.y * _PulseSpeed * 6.2831853);

                half3 normalWS = normalize(input.normalWS);
                half3 viewDirWS = normalize(input.viewDirWS);
                half rim = pow(1.0 - saturate(dot(normalWS, viewDirWS)), _FresnelPower);

                half3 emission = _BaseColor.rgb * _EmissionBoost * (crack * pulse + rim * 0.5);
                half alpha = saturate(_Opacity * (0.4 + crack * 0.6));
                return half4(emission, alpha);
            }
            ENDHLSL
        }
    }
}
