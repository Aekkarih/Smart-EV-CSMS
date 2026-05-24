#include <WiFi.h>
#include <ModbusIP_ESP8266.h>

// --- ตั้งค่า Inverter (ต้องใส่ เพื่อให้ไปเกาะอ่านค่าได้) ---
const char* ssid = "SUN2000-102287547528"; 
const char* password = "Changeme";
IPAddress remote(192, 168, 1, 139);
const int slave_id = 0;

// --- ตั้งค่า Serial เพื่อส่งหา ESP8266 ---
#define RXD2 16
#define TXD2 17 // ต่อขา 17 นี้ เข้ากับขา D1 ของ ESP8266

ModbusIP mb;
uint16_t dc_volt_raw, solar_power_raw[2], dc_curr_raw, ac_volt_raw;

int32_t getInt32(uint16_t data[2]) {
  return ((int32_t)data[0] << 16) | data[1];
}

void setup() {
  Serial.begin(115200); // ดูในคอม
  
  // เริ่มต้นการส่งข้อมูลหา ESP8266
  Serial2.begin(9600, SERIAL_8N1, RXD2, TXD2);

  // เชื่อมต่อ WiFi Inverter (เกาะยาวๆ ไม่ต้องสลับแล้ว)
  Serial.println("Connecting to Inverter WiFi...");
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nConnected to Inverter!");
  
  mb.client(); // เริ่มต้น Modbus
}

void loop() {
  // เช็คว่ายังเกาะ Inverter อยู่ไหม ถ้าหลุดให้ต่อใหม่
  if (WiFi.status() != WL_CONNECTED) {
     WiFi.disconnect();
     WiFi.reconnect();
     delay(1000);
  }

  if (mb.isConnected(remote)) {
    // 1. อ่านค่า Modbus (Logic เดิมของคุณ)
    mb.readHreg(remote, 32016, &dc_volt_raw, 1, nullptr, slave_id); // V DC
    mb.readHreg(remote, 32017, &dc_curr_raw, 1, nullptr, slave_id); // I DC
    mb.readHreg(remote, 32080, solar_power_raw, 2, nullptr, slave_id); // Power
    mb.readHreg(remote, 32066, &ac_volt_raw, 1, nullptr, slave_id); // Grid V

    mb.task();
    delay(100); 

    // 2. แปลงค่า
    float v_dc = dc_volt_raw / 10.0;
    float i_dc = dc_curr_raw / 100.0; 
    int32_t w = getInt32(solar_power_raw);
    float v_ac = ac_volt_raw / 10.0;

    // 3. สร้าง JSON String
    String json = "{";
    json += "\"v\":" + String(v_dc, 1) + ",";
    json += "\"i\":" + String(i_dc, 2) + ",";
    json += "\"w\":" + String(w) + ",";
    json += "\"gv\":" + String(v_ac, 1);
    json += "}";

    // 4. ส่งไปหา ESP8266 ทางสายไฟ (Serial2)
    Serial2.println(json); 

    // แสดงผลใน Serial Monitor (ดูว่าค่าออกไหม)
    Serial.print("Sent to ESP8266: ");
    Serial.println(json);

  } else {
    mb.connect(remote, 6607);
    Serial.println("Reconnecting Modbus...");
  }
  
  delay(2000); // อ่านและส่งทุกๆ 2 วินาที (Real-time)
}
