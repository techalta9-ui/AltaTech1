package ge.altatech.kiosk

import android.app.admin.DeviceAdminReceiver

/**
 * Device Owner რეჟიმი (არასავალდებულო, მაგრამ იძლევა სრულ ბლოკს):
 *   adb shell dpm set-device-owner ge.altatech.kiosk/.KioskAdminReceiver
 * (ტელეფონზე Google ანგარიში არ უნდა იყოს დამატებული ბრძანების გაშვებისას)
 */
class KioskAdminReceiver : DeviceAdminReceiver()
