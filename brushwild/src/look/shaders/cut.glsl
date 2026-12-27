// A letter cut deep into stone: dark, with light on its lower edge. Solid, so that strokes in front of it hide it.
precision highp float;
uniform mat4 viewMatrix, projectionMatrix;
in vec3 position;
in vec2 way;               // 0 for the lit edge, 1 for the dark cut, and how far down it lies, 0 to 1
out vec2 at;
void main() { at = way; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }
//--
precision highp float;
uniform vec3 dark, edge;
in vec2 at;
out vec4 result;
void main() { result = vec4(mix(edge, dark * mix(0.82, 1.35, at.y), step(0.5, at.x)), 1.0); }
