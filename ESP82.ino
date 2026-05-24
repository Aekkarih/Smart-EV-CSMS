#include <ESP8266WiFi.h>
#include <ESP8266WebServer.h>
#include <SoftwareSerial.h>

// --- ตั้งค่า WiFi บ้าน (ใส่ตรงนี้แทน) ---
const char* ssid = "EV-S"; 
const char* password = "50144323";

// สร้างขา Serial จำลองรับข้อมูลจาก ESP32 (ขา D1)
SoftwareSerial esp32Serial(D1, D2); // RX=D1, TX=D2

ESP8266WebServer server(80);

// ตัวแปรเก็บข้อมูลล่าสุด
String currentJson = "{\"v\":0,\"i\":0,\"w\":0,\"gv\":0}";

void setup() {
  Serial.begin(115200);   // ดูในคอม
  esp32Serial.begin(9600); // รับจาก ESP32

  // เชื่อมต่อ WiFi บ้าน
  Serial.println("\nConnecting to Home WiFi...");
  WiFi.begin(ssid, password);
  while (WiFi.status() != WL_CONNECTED) {
    delay(500);
    Serial.print(".");
  }
  Serial.println("\nWiFi Connected!");
  Serial.print("IP Address for Dashboard: ");
  Serial.println(WiFi.localIP()); // ** เอา IP นี้ไปแก้ใน Node.js **

  // สร้างหน้า /data ให้ Node.js มาดึง
  server.on("/data", [](){
    server.sendHeader("Access-Control-Allow-Origin", "*");
    server.send(200, "application/json", currentJson);
    Serial.println("Dashboard pulled data.");
  });

  server.begin();
}

void loop() {
  server.handleClient(); // เลี้ยง Server

  // ถ้ามีข้อมูลส่งมาจาก ESP32 ทางสาย D1
  if (esp32Serial.available()) {
    String line = esp32Serial.readStringUntil('\n'); // อ่านจนจบหนึ่งบรรทัด
    line.trim();

    // เช็คความถูกต้องเบื้องต้น
    if (line.startsWith("{") && line.endsWith("}")) {
       currentJson = line; // อัปเดตค่าล่าสุด
       Serial.println("Updated: " + currentJson);
    }
  }
}
