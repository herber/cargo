#!/bin/sh
# Stands in for the Bluetooth listener: repeats the beacon in $CARGO_BEACON.
echo on
while :; do [ -s "$CARGO_BEACON" ] && cat "$CARGO_BEACON"; sleep 0.1; done
