// Doubles a number, to prove that module workers run.
onmessage = (e) => postMessage(e.data * 2);
