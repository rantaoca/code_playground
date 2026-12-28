// Colours one splat. The same profile as Spark's own shader, but it writes the colours as they are,
// because the picture is finished on paper in a later step.
precision highp float;
precision highp int;
#include <splatDefines>

uniform float minAlpha;
in vec4 vRgba;
in vec2 vSplatUv;
in vec3 vNdc;
flat in uint vSplatIndex;
flat in float adjustedStdDev;
out vec4 fragColor;

void main() {
  float z2 = dot(vSplatUv, vSplatUv);
  if (z2 > adjustedStdDev * adjustedStdDev) discard;
  float alpha = vRgba.a, fall = exp(-0.5 * z2);
  // Above 1 the middle is flat and the edge is crisper.
  alpha = alpha <= 1.0 ? alpha * fall : 1.0 - pow(1.0 - fall, exp((alpha * alpha - 1.0) / 2.718281828));
  if (alpha < minAlpha) discard;
  fragColor = vec4(vRgba.rgb * alpha, alpha);
}
