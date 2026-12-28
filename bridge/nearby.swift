// Listens for a phone that answers Cargo's QR code. macOS only gives Bluetooth
// beacons to a native program. It prints what it hears, one line each, and
// Cargo throws away everything that was not meant for it. It never sends.
import CoreBluetooth
import Foundation

func say(_ line: String) { FileHandle.standardOutput.write(Data((line + "\n").utf8)) }

final class Ear: NSObject, CBCentralManagerDelegate {
  // The FIDO Alliance's address, and Google's from before it had one.
  let services = [CBUUID(string: "FFF9"), CBUUID(string: "FDE2")]

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    switch central.state {
    case .poweredOn:
      say("on")
      central.scanForPeripherals(withServices: services, options: [CBCentralManagerScanOptionAllowDuplicatesKey: true])
    case .poweredOff: say("off")
    case .unauthorized: say("denied")
    case .unsupported: say("none")
    default: break
    }
  }

  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral, advertisementData: [String: Any], rssi: NSNumber) {
    guard let all = advertisementData[CBAdvertisementDataServiceDataKey] as? [CBUUID: Data] else { return }
    for service in services {
      if let data = all[service], data.count == 20 { say(data.map { String(format: "%02x", $0) }.joined()) }
    }
  }
}

// Gone when Cargo is.
DispatchQueue.global().async {
  while !FileHandle.standardInput.availableData.isEmpty {}
  exit(0)
}

let ear = Ear()
let manager = CBCentralManager(delegate: ear, queue: nil)
RunLoop.main.run()
