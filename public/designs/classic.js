// Classic: the original three steps, each appearing under the one before.
window.Designs.classic = {
  visible: (step) => ['step-service', 'step-time', 'step-details'].slice(0, step),
  advanceOnSelect: true,
  setup() {},
};
