// WEFT / SmokedCrystal — raised crystal surfaces: high fresnel, low roughness,
// controlled edge light (token: smoked-crystal).
Shader "Weft/SmokedCrystal"
{
    Properties
    {
        _BaseColor("Base", Color) = (0.114, 0.16, 0.208, 1)
        _Opacity("Opacity", Range(0, 1)) = 0.9
        _Roughness("Roughness", Range(0, 1)) = 0.06
        _Metallic("Metallic", Range(0, 1)) = 0.15
        _FresnelPower("Fresnel Power", Range(0.25, 8)) = 4.5
        _EdgeColor("Edge Light", Color) = (0.396, 0.894, 0.82, 1)
        _EdgeIntensity("Edge Intensity", Range(0, 2)) = 0.7
        _DepthFade("Depth Fade (m)", Range(0, 2)) = 0.25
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

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half _Opacity, _Roughness, _Metallic, _FresnelPower, _EdgeIntensity, _DepthFade;
                half4 _EdgeColor;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 positionWS : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float3 viewDirWS  : TEXCOORD2;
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
                return output;
            }

            half4 frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(input);
                InputData inputData = (InputData)0;
                inputData.positionWS = input.positionWS;
                inputData.normalWS = normalize(input.normalWS);
                inputData.viewDirectionWS = normalize(input.viewDirWS);
                inputData.bakedGI = half3(0.08, 0.09, 0.1);

                SurfaceData surfaceData = (SurfaceData)0;
                surfaceData.albedo = _BaseColor.rgb;
                surfaceData.metallic = _Metallic;
                surfaceData.specular = half3(0.5, 0.5, 0.5);
                surfaceData.smoothness = 1.0 - _Roughness;
                surfaceData.occlusion = 1;
                surfaceData.alpha = _BaseColor.a * _Opacity;

                half4 color = UniversalFragmentPBR(inputData, surfaceData);
                half fresnel = pow(1.0 - saturate(dot(inputData.normalWS, inputData.viewDirectionWS)), _FresnelPower);
                color.rgb += _EdgeColor.rgb * fresnel * _EdgeIntensity;
                color.a = saturate(_BaseColor.a * _Opacity + fresnel * 0.15);
                return color;
            }
            ENDHLSL
        }
    }
}
