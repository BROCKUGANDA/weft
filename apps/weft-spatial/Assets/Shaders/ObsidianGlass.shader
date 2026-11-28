// WEFT / ObsidianGlass — dark glass panel material (token: obsidian-glass).
// PBR base with controlled fresnel edge light and scene-depth fade so panels
// read as glass without eating the environment. Transparency is intentional
// and bound to the theme's panelOpacity.
Shader "Weft/ObsidianGlass"
{
    Properties
    {
        _BaseColor("Base", Color) = (0.043, 0.055, 0.075, 1)
        _Opacity("Opacity", Range(0, 1)) = 0.72
        _Roughness("Roughness", Range(0, 1)) = 0.18
        _Metallic("Metallic", Range(0, 1)) = 0.05
        _FresnelPower("Fresnel Power", Range(0.25, 8)) = 3.2
        _EdgeColor("Edge Light", Color) = (0.396, 0.894, 0.82, 1)
        _EdgeIntensity("Edge Intensity", Range(0, 2)) = 0.5
        _DepthFade("Depth Fade (m)", Range(0, 2)) = 0.35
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
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half _Opacity, _Roughness, _Metallic, _FresnelPower, _EdgeIntensity, _DepthFade;
                half4 _EdgeColor;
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
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float3 viewDirWS  : TEXCOORD2;
                float4 screenPos  : TEXCOORD3;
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
                output.positionWS = posIn.positionWS;
                output.normalWS = normIn.normalWS;
                output.viewDirWS = GetWorldSpaceViewDir(posIn.positionWS);
                output.screenPos = ComputeScreenPos(posIn.positionCS);
                return output;
            }

            half4 frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(input);

                // Depth fade: soften toward occluders so glass never hard-cuts.
                float2 uv = input.screenPos.xy / max(input.screenPos.w, 1e-4);
                float rawDepth = SampleSceneDepth(uv);
                float sceneEye = LinearEyeDepth(rawDepth, _ZBufferParams);
                float surfaceEye = LinearEyeDepth(input.positionCS.z, _ZBufferParams);
                float depthDelta = sceneEye - surfaceEye;
                half fade = saturate(depthDelta / max(_DepthFade, 1e-3));

                InputData inputData = (InputData)0;
                inputData.positionWS = input.positionWS;
                inputData.normalWS = normalize(input.normalWS);
                inputData.viewDirectionWS = normalize(input.viewDirWS);
                inputData.bakedGI = half3(0.1, 0.1, 0.11); // panels are emissive-lit, not GI-lit

                SurfaceData surfaceData = (SurfaceData)0;
                surfaceData.albedo = _BaseColor.rgb;
                surfaceData.metallic = _Metallic;
                surfaceData.specular = half3(0.35, 0.35, 0.35);
                surfaceData.smoothness = 1.0 - _Roughness;
                surfaceData.occlusion = 1;
                surfaceData.emission = half3(0, 0, 0);
                surfaceData.alpha = _Opacity * _BaseColor.a;

                half4 color = UniversalFragmentPBR(inputData, surfaceData);

                half fresnel = pow(1.0 - saturate(dot(normalize(input.normalWS), normalize(input.viewDirWS))), _FresnelPower);
                color.rgb += _EdgeColor.rgb * fresnel * _EdgeIntensity;
                color.a = lerp(0.06, _BaseColor.a * _Opacity, fade) + fresnel * 0.12;
                return saturate(color);
            }
            ENDHLSL
        }
    }
}
