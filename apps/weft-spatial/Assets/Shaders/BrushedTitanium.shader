// WEFT / BrushedTitanium — structural frames, docks and the emergency stop
// housing. Anisotropic-feel via fine procedural striations (token:
// brushed-titanium). Opaque, deliberately non-emissive.
Shader "Weft/BrushedTitanium"
{
    Properties
    {
        _BaseColor("Base", Color) = (0.365, 0.412, 0.459, 1)
        _Roughness("Roughness", Range(0, 1)) = 0.42
        _Metallic("Metallic", Range(0, 1)) = 0.92
        _FresnelPower("Fresnel Power", Range(0.25, 8)) = 2.5
        _EdgeColor("Edge Light", Color) = (0.62, 0.65, 0.68, 1)
        _EdgeIntensity("Edge Intensity", Range(0, 1)) = 0.25
        _StriationScale("Striation Scale", Range(1, 512)) = 160
    }

    SubShader
    {
        Tags { "RenderType" = "Opaque" "Queue" = "Geometry" "RenderPipeline" = "UniversalPipeline" }

        Pass
        {
            Name "Forward"
            Tags { "LightMode" = "UniversalForward" }
            Cull Back

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma multi_compile_instancing

            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _BaseColor;
                half _Roughness, _Metallic, _FresnelPower, _EdgeIntensity, _StriationScale;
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
                output.positionWS = posIn.positionWS;
                output.normalWS = normIn.normalWS;
                output.viewDirWS = GetWorldSpaceViewDir(posIn.positionWS);
                output.uv = input.uv;
                return output;
            }

            half4 frag(Varyings input) : SV_Target
            {
                UNITY_SETUP_INSTANCE_ID(input);

                // Fine directional striations perturb smoothness only — cheap
                // brushed-metal read without a texture.
                float striation = frac(input.uv.y * _StriationScale) * 2.0 - 1.0;
                half roughness = saturate(_Roughness + striation * 0.03);

                InputData inputData = (InputData)0;
                inputData.positionWS = input.positionWS;
                inputData.normalWS = normalize(input.normalWS);
                inputData.viewDirectionWS = normalize(input.viewDirWS);

                SurfaceData surfaceData = (SurfaceData)0;
                surfaceData.albedo = _BaseColor.rgb;
                surfaceData.metallic = _Metallic;
                surfaceData.specular = half3(0.5, 0.5, 0.5);
                surfaceData.smoothness = 1.0 - roughness;
                surfaceData.occlusion = 1;
                surfaceData.alpha = 1;

                half4 color = UniversalFragmentPBR(inputData, surfaceData);
                half fresnel = pow(1.0 - saturate(dot(inputData.normalWS, inputData.viewDirectionWS)), _FresnelPower);
                color.rgb += _EdgeColor.rgb * fresnel * _EdgeIntensity;
                return saturate(color);
            }
            ENDHLSL
        }
    }
}
