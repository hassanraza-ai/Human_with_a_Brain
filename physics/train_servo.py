"""Fit the shared motor network by imitating a torque-limited impedance controller.

Run with Python and NumPy. The four inputs are position correction, braking,
gravity compensation and posture correction, in fractions of available torque.
Independent copies of this learned nonlinear map run on each simulated joint.
"""

import argparse
import json
from pathlib import Path

import numpy as np

parser = argparse.ArgumentParser()
parser.add_argument('--width', type=int, choices=[8, 16, 24, 32, 48, 64], default=16)
width = parser.parse_args().width
rng = np.random.default_rng(31)


def examples(count):
    # Include both fine balance and large corrective motions near joint limits.
    scale = rng.choice([0.08, 0.4, 1.2], (count, 1))
    inputs = np.clip(rng.normal(size=(count, 4)) * scale, -2, 2)
    inputs[rng.random(count) < 0.8, 3] = 0
    # Increase damping on large excursions, with a bounded total effort.
    error, brake, load, posture = inputs.T
    target = np.tanh(error + brake * (1 + 0.15 * np.abs(error)) + load + posture)
    return inputs, target


# Bias-free odd activations ensure exactly zero effort for a zero state.
x, y = examples(32768)
hidden = rng.normal(0, 0.52, (4, width))
readout = rng.normal(0, 0.2, width)
params = [hidden, readout]
first = [np.zeros_like(w) for w in params]
second = [np.zeros_like(w) for w in params]
for step in range(1, 6001):
    batch = rng.integers(len(x), size=512)
    features = np.tanh(x[batch] @ hidden)
    estimate = np.tanh(features @ readout)
    delta = (estimate - y[batch]) * (1 - estimate**2) / len(batch)
    grads = [x[batch].T @ (np.outer(delta, readout) * (1 - features**2)), features.T @ delta]
    for i, grad in enumerate(grads):
        first[i] = 0.9 * first[i] + 0.1 * grad
        second[i] = 0.999 * second[i] + 0.001 * grad**2
        lr = 0.008 * (1 - 0.95 * step / 6000)
        params[i] -= lr * first[i] / (1 - 0.9**step) / (
            np.sqrt(second[i] / (1 - 0.999**step)) + 1e-8
        )

test, target = examples(8192)
prediction = np.tanh(np.tanh(test @ hidden) @ readout)
print("Held-out normalized torque RMSE", np.sqrt(np.mean((prediction - target) ** 2)))
Path(__file__).with_name("servo.json" if width == 16 else f"servo-{width}.json").write_text(
    json.dumps({"hidden": hidden.T.tolist(), "readout": readout.tolist()}, indent=2) + "\n"
)
