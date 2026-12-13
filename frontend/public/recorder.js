// Send mono frames in small batches. Never connect microphone samples to the output.
class InterviewRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(2048);
    this.offset = 0;
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (input)
      for (const x of input) {
        this.frame[this.offset++] = x;
        if (this.offset === this.frame.length) {
          this.port.postMessage(this.frame);
          this.offset = 0;
        }
      }
    return true;
  }
}
registerProcessor("interview-recorder", InterviewRecorder);
