package dev.gofarther.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(GoFartherPlugin.class);
        registerPlugin(PhoneToolsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
